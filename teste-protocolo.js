// Confere o protocolo.js contra os exemplos do PDF oficial ("Example Protocol Packets").
// Rodar: node teste-protocolo.js
const P = require('./protocolo.js');
let falhas = 0;
function igual(nome, obtido, esperado) {
  const a = Array.from(obtido).join(','), b = esperado.join(',');
  if (a === b) console.log('ok   ' + nome);
  else { falhas++; console.log('FALHA ' + nome + '\n   obtido   ' + a + '\n   esperado ' + b); }
}
const T = P.TIPO, O = P.OP;

// Exemplos do manual
igual('foco auto na câmera 4', P.pacote(0, 1, T.VOID, O.ATRIBUIR, [], 4), [4, 4, 0, 0, 0, 1, 0, 0]);
igual('liga OIS em todas', P.pacote(0, 6, T.VOID, O.ATRIBUIR, [1], 255), [255, 5, 0, 0, 0, 6, 0, 0, 1, 0, 0, 0]);
igual('exposição 10 ms na câmera 4', P.pacote(1, 5, T.INT32, O.ATRIBUIR, [10000], 4), [4, 8, 0, 0, 1, 5, 3, 0, 0x10, 0x27, 0, 0]);
igual('soma 15% na zebra', P.pacote(4, 2, T.FIXED16, O.SOMAR, [0.15], 4), [4, 6, 0, 0, 4, 2, 128, 1, 0x33, 0x01, 0, 0]);
igual('1080p 23.98 em todas', P.pacote(1, 0, T.INT8, O.ATRIBUIR, [24, 1, 3, 0, 0], 255), [255, 9, 0, 0, 1, 0, 1, 0, 24, 1, 3, 0, 0, 0, 0, 0]);
igual('gamma -0.3 (fixed16 = 0xfd9a)', P.pacote(8, 1, T.FIXED16, O.SOMAR, [-0.3], 255).slice(8, 10), [0x9a, 0xfd]);

// Comandos do app
igual('ISO 800', P.CMD.iso(800), [255, 8, 0, 0, 1, 14, 3, 0, 0x20, 0x03, 0, 0]);
igual('obturador 180°', P.CMD.obturador(180), [255, 8, 0, 0, 1, 11, 3, 0, 0x50, 0x46, 0, 0]);
igual('balanço 5600K tint 0', P.CMD.balanco(5600, 0), [255, 8, 0, 0, 1, 2, 2, 0, 0xe0, 0x15, 0, 0]);
igual('foco 0,5', P.CMD.foco(0.5), [255, 6, 0, 0, 0, 0, 128, 0, 0x00, 0x04, 0, 0]);
igual('foco passo -0,01', P.CMD.focoSomar(-0.01), [255, 6, 0, 0, 0, 0, 128, 1, 0xec, 0xff, 0, 0]);
igual('gravar (sem estado anterior)', P.CMD.transporte(2), [255, 9, 0, 0, 10, 1, 1, 0, 2, 0, 0, 0, 0, 0, 0, 0]);
igual('parar mantendo mídia', P.CMD.transporte(0, [2, 0, 32, 1, 0]), [255, 9, 0, 0, 10, 1, 1, 0, 0, 0, 32, 1, 0, 0, 0, 0]);

// Íris f/2.8 -> AV ~ 2.97 ; volta para f/2.8
const av = P.fParaAv(2.8);
igual('íris f/2.8 ida e volta', [Math.round(P.avParaF(av) * 10) / 10], [2.8]);

// Leitura: duas mensagens na mesma notificação (ISO 400 + transporte gravando)
const nota = new Uint8Array([255, 8, 0, 0, 1, 14, 3, 0, 0x90, 0x01, 0, 0, 255, 9, 0, 0, 10, 1, 1, 0, 2, 0, 32, 1, 0, 0, 0, 0]);
const m = P.ler(nota);
igual('lê 2 mensagens', [m.length], [2]);
igual('lê ISO 400', [m[0].grupo, m[0].param, m[0].valores[0]], [1, 14, 400]);
igual('lê transporte', m[1].valores, [2, 0, 32, 1, 0]);
igual('lê fixed16 0,5', P.ler(P.CMD.foco(0.5))[0].valores, [0.5]);
igual('lê offset dentro de DataView', P.ler(new DataView(new Uint8Array([9, 9].concat(Array.from(P.CMD.iso(1600)))).buffer, 2))[0].valores, [1600]);

// Timecode BCD (exemplo do manual: 09:12:53:10 = 0x09125310, little endian)
igual('timecode', [P.timecode(new Uint8Array([0x10, 0x53, 0x12, 0x09]))], ['09:12:53:10']);
igual('flags 0x27', P.flags(0x27), ['Câmera ligada', 'Conectada', 'Pareada', 'Câmera pronta']);

console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
