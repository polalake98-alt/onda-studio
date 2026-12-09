# Onda Studio

Gravador de áudio para navegador e Windows 11. O Estúdio oferece retorno ao vivo, filtros, presets e medidores. Na Biblioteca, você pode revisar a forma de onda, ajustar cortes de pausas, comparar a prévia e exportar em WAV de 24 bits.

Em **Aparência**, escolha um preset, personalize as cores e o estilo do fundo ou salve seu próprio visual. O programa guarda a preferência no perfil local.

## Rodar a versão web

A versão web usa HTML, CSS, módulos JavaScript e Web Audio. Para rodá-la localmente, inicie um servidor com Python 3 na raiz e abra `http://localhost:8000`.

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
