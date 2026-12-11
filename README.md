# Onda Studio

Gravador de áudio para navegador e Windows 11, com monitoramento ao vivo, filtros, edição de pausas e exportação em WAV de 24 bits.

Audio recorder for the web and Windows 11 with live monitoring, filters, pause editing, and 24-bit WAV export.

## Instalar no Windows 11 · Install on Windows 11

Baixe `Onda-Studio-Instalar.exe`, abra o instalador e escolha as pastas do programa e dos dados. A primeira instalação requer internet para baixar o Electron. [Baixar instalador](https://github.com/polalake98-alt/onda-studio/releases/latest/download/Onda-Studio-Instalar.exe)

Download `Onda-Studio-Instalar.exe`, run it, and choose the program and data folders. The first installation needs an internet connection to download Electron. [Download installer](https://github.com/polalake98-alt/onda-studio/releases/latest/download/Onda-Studio-Instalar.exe)

[Manual em português](docs/manual-pt-br.md) · [English manual](docs/manual-en.md) · [Downloads e SHA-256](https://github.com/polalake98-alt/onda-studio/releases/latest)

## Versão web · Web version

A versão web tem um download próprio. Extraia o ZIP, abra o terminal na pasta que contém `index.html` e siga o guia. [Baixar versão web](https://github.com/polalake98-alt/onda-studio/releases/latest/download/Onda-Studio-1.9.0-web.zip) · [Pasta da versão web](dist/)

The web edition has its own download. Extract the ZIP, open a terminal in the folder containing `index.html`, and follow the guide. [Download web edition](https://github.com/polalake98-alt/onda-studio/releases/latest/download/Onda-Studio-1.9.0-web.zip) · [Web source folder](dist/)

### Rodar a partir do código-fonte

A versão web usa HTML, CSS, módulos JavaScript e Web Audio. Na raiz do repositório ou do ZIP completo de fontes, inicie um servidor com Python 3 e abra `http://localhost:8000`.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

O microfone requer permissão no navegador e um contexto seguro, como `localhost` ou uma página HTTPS.

## Gerar os executáveis para Windows

Com Python 3 e o NSIS 3.11 disponíveis, execute a partir da raiz do projeto.

```sh
python windows/build.py
```

O comando gera `Onda-Studio-Instalar.exe` e `Onda-Studio-Remover.exe` em `build/windows/`. Use `--output` para escolher outra pasta e `--makensis` para informar o caminho do compilador.

O código compartilhado fica em `dist/`. A pasta `windows/app/` contém a aplicação Electron e `windows/` contém os scripts NSIS. O processo de compilação usa o mesmo renderizador da versão web e inclui o controle de importação de áudio na Biblioteca do Windows.

No Windows 11 de 64 bits, o instalador pede pastas separadas para o programa e os dados em unidades fora do C:. Em uma instalação nova ele baixa o Electron 41.5.2 e verifica o SHA-256. Uma atualização pode reutilizar o runtime que já está instalado.

## Licenças

O código próprio do Onda Studio é distribuído sob a licença MIT. O aviso de direitos autorais é de 2026, em nome de Suntnil. [Licença MIT](LICENSE)

RNNoise, a integração Jitsi, as fontes, o NSIS e o Electron acompanham suas licenças e avisos. Os créditos estão disponíveis na interface em **Licenças e créditos**. [Componentes e versões](dist/licencas/COMPONENTES.txt)
