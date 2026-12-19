/*
 * Protocolo de controle da Blackmagic por Bluetooth.
 * Fonte: "Blackmagic Camera Control" (PDF oficial, seções "Blackmagic SDI
 * Camera Control Protocol" v1.6.2 e "Blackmagic Bluetooth Camera Control").
 * Sem dependências: roda no navegador (window.BMProto) e no Node (testes).
 */
(function (root) {
  'use strict';

  var UUID = {
    servico: '291d567a-6d75-11e6-8b77-86f30ca893d3',
    saida: '5dd3465f-1aee-4299-8493-d2eca2f8e1bb',      // enviar comandos
    entrada: 'b864e140-76a0-416a-bf30-5876504537d9',    // receber comandos (notificações)
    timecode: '6d8f2110-86f1-41bf-9afb-451d87e976c8',
    estado: '7fe8691d-95dc-4fc5-8abd-ca74339b51b9',     // flags; escrever 0x01 liga e inicia o pareamento
    nome: 'ffac0c52-c9fb-41a0-b063-cc76282eb89c',
    versao: '8f1fd018-b508-456f-8f82-3d392bee2706',
    infoServico: 0x180a,
    modelo: 0x2a24
  };

  var TIPO = { VOID: 0, INT8: 1, INT16: 2, INT32: 3, INT64: 4, TEXTO: 5, FIXED16: 128 };
  var OP = { ATRIBUIR: 0, SOMAR: 1 };

  var FLAGS_ESTADO = [
    [0x01, 'Câmera ligada'], [0x02, 'Conectada'], [0x04, 'Pareada'],
    [0x08, 'Versões conferidas'], [0x10, 'Dados iniciais recebidos'], [0x20, 'Câmera pronta']
  ];

  function codificar(tipo, valores) {
    var out = [];
    if (tipo === TIPO.TEXTO) {
      var b = new TextEncoder().encode(String(valores || ''));
      for (var j = 0; j < b.length; j++) out.push(b[j]);
      return out;
    }
    (valores || []).forEach(function (v) {
      if (tipo === TIPO.VOID || tipo === TIPO.INT8) {
        out.push((tipo === TIPO.VOID ? (v ? 1 : 0) : v) & 0xff);
      } else if (tipo === TIPO.INT16) {
        out.push(v & 0xff, (v >> 8) & 0xff);
      } else if (tipo === TIPO.FIXED16) {
        var f = Math.round(v * 2048); // 5.11: valor real x 2^11
        out.push(f & 0xff, (f >> 8) & 0xff);
      } else if (tipo === TIPO.INT32) {
        out.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff);
      } else {
        throw new Error('Tipo não suportado: ' + tipo);
      }
    });
    return out;
  }

  // Cabeçalho [destino, tamanho, comando 0, reservado] + [grupo, parâmetro, tipo, operação] + dados,
  // completado com zeros até múltiplo de 4. O tamanho não conta cabeçalho nem preenchimento.
  function pacote(grupo, param, tipo, op, valores, destino) {
    var dados = codificar(tipo, valores);
    var tam = 4 + dados.length;
    var bytes = [destino == null ? 255 : destino, tam, 0, 0, grupo, param, tipo, op].concat(dados);
    while (bytes.length % 4) bytes.push(0);
    return new Uint8Array(bytes);
  }

  function decodificar(tipo, d) {
    if (tipo === TIPO.TEXTO) return new TextDecoder().decode(d);
    var dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    var tam = { 0: 1, 1: 1, 2: 2, 3: 4, 4: 8, 128: 2 }[tipo];
    if (!tam) return Array.prototype.slice.call(d);
    var r = [];
    for (var k = 0; k + tam <= d.length; k += tam) {
      if (tipo === TIPO.VOID) r.push(d[k] !== 0);
      else if (tipo === TIPO.INT8) r.push(dv.getInt8(k));
      else if (tipo === TIPO.INT16) r.push(dv.getInt16(k, true));
      else if (tipo === TIPO.INT32) r.push(dv.getInt32(k, true));
      else if (tipo === TIPO.INT64) r.push(Number(dv.getBigInt64(k, true)));
      else if (tipo === TIPO.FIXED16) r.push(dv.getInt16(k, true) / 2048);
    }
    return r;
  }

  function comoBytes(buf) {
    if (buf instanceof Uint8Array) return buf;
    if (buf && buf.buffer) return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    return new Uint8Array(buf);
  }

  // Uma notificação pode trazer várias mensagens seguidas.
  function ler(buf) {
    var u = comoBytes(buf), msgs = [], i = 0;
    while (i + 4 <= u.length) {
      var destino = u[i], tam = u[i + 1], cmd = u[i + 2];
      if (tam === 0 && destino === 0 && cmd === 0) break;
      var corpo = u.subarray(i + 4, i + 4 + tam);
      if (cmd === 0 && corpo.length >= 4) {
        msgs.push({ destino: destino, grupo: corpo[0], param: corpo[1], tipo: corpo[2], op: corpo[3],
          valores: decodificar(corpo[2], corpo.subarray(4)) });
      }
      i += 4 + tam;
      while (i % 4) i++;
    }
    return msgs;
  }

  // Timecode: número BCD de 32 bits, little endian (09:12:53:10 = 0x09125310).
  function timecode(buf) {
    var u = comoBytes(buf);
    if (u.length < 4) return null;
    var n = (u[0] | (u[1] << 8) | (u[2] << 16) | (u[3] << 24)) >>> 0;
    var h = ('00000000' + n.toString(16)).slice(-8);
    return h.slice(0, 2) + ':' + h.slice(2, 4) + ':' + h.slice(4, 6) + ':' + h.slice(6, 8);
  }

  function flags(byte) {
    return FLAGS_ESTADO.filter(function (f) { return byte & f[0]; }).map(function (f) { return f[1]; });
  }

  // Íris: AV = 2 x log2(f)  (o PDF: fnumber = sqrt(2^AV))
  function fParaAv(f) { return 2 * Math.log(f) / Math.LN2; }
  function avParaF(av) { return Math.sqrt(Math.pow(2, av)); }

  var CMD = {
    foco: function (v) { return pacote(0, 0, TIPO.FIXED16, OP.ATRIBUIR, [Math.max(0, Math.min(1, v))]); },
    focoSomar: function (d) { return pacote(0, 0, TIPO.FIXED16, OP.SOMAR, [d]); },
    focoAuto: function () { return pacote(0, 1, TIPO.VOID, OP.ATRIBUIR, []); },
    iris: function (f) { return pacote(0, 2, TIPO.FIXED16, OP.ATRIBUIR, [fParaAv(f)]); },
    balanco: function (kelvin, tint) { return pacote(1, 2, TIPO.INT16, OP.ATRIBUIR, [kelvin, tint || 0]); },
    obturador: function (graus) { return pacote(1, 11, TIPO.INT32, OP.ATRIBUIR, [Math.round(graus * 100)]); },
    iso: function (iso) { return pacote(1, 14, TIPO.INT32, OP.ATRIBUIR, [iso]); },
    // 10.1: [modo, velocidade, flags, mídia 1, mídia 2]; modo 0 = preview, 1 = play, 2 = gravar
    transporte: function (modo, atual) {
      var a = (atual && atual.length >= 5) ? atual.slice(0, 5) : [0, 0, 0, 0, 0];
      a[0] = modo;
      if (modo !== 1) a[1] = 0;
      return pacote(10, 1, TIPO.INT8, OP.ATRIBUIR, a);
    }
  };

  var api = { bytes: comoBytes, UUID: UUID, TIPO: TIPO, OP: OP, pacote: pacote, ler: ler, timecode: timecode, flags: flags,
    fParaAv: fParaAv, avParaF: avParaF, CMD: CMD };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BMProto = api;
})(typeof window !== 'undefined' ? window : this);
