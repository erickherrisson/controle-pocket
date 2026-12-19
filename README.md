# Controle Pocket 4K

Controle da Blackmagic Pocket Cinema Camera 4K pelo iPhone, por Bluetooth.
Página web: abra no app **Bluefy** (navegador com Web Bluetooth); o Safari
não acessa o Bluetooth.

Estado atual: **prova de conexão** (parear, gravar, exposição, foco).

- `protocolo.js` — monta e lê as mensagens da câmera, conforme o PDF oficial
  "Blackmagic Camera Control" (SDI Camera Control Protocol + seção Bluetooth).
- `teste-protocolo.js` — confere o protocolo contra os exemplos do manual:
  `node teste-protocolo.js`.

O pareamento exige o código de 6 dígitos mostrado na tela da câmera.
