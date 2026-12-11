# Manual do Onda Studio

O Onda Studio grava áudio, permite ouvir o microfone com ou sem filtros e organiza as gravações em uma biblioteca. Você pode revisar a forma de onda, encurtar pausas e exportar o áudio em WAV de 24 bits.

[Read in English](manual-en.md) · [Voltar ao projeto](../README.md)

## Instalar no Windows 11

Você precisa do Windows 11 de 64 bits (x64), de uma unidade local diferente de `C:` para as pastas do Onda e de internet na primeira instalação. Use um microfone se quiser gravar. A edição de arquivos importados também funciona com o microfone desligado.

1. Abra a release mais recente. Em **Assets**, baixe `Onda-Studio-Instalar.exe`. [Downloads oficiais](https://github.com/polalake98-alt/onda-studio/releases/latest)
2. Abra o arquivo baixado. Em **Pasta do programa**, escolha uma pasta vazia, como `D:\Onda Studio`.
3. Em **Pasta de dados**, escolha outra pasta vazia, como `D:\Onda Studio Dados`. Use duas pastas independentes na mesma unidade ou em unidades diferentes.
4. Aguarde a instalação. Na primeira vez, o instalador baixa o Electron de sua distribuição oficial e verifica a integridade do arquivo.
5. Clique em **Sim** na pergunta **Abrir agora?**. Nas próximas vezes, abra `Onda Studio.exe` na pasta do programa.

Para conferir o instalador antes de abrir, execute o comando abaixo no PowerShell na pasta onde ele foi baixado e compare com o SHA-256 da release. [Hashes dos downloads](https://github.com/polalake98-alt/onda-studio/releases/latest)

```powershell
Get-FileHash .\Onda-Studio-Instalar.exe -Algorithm SHA256
```

### Atualizar

Feche o Onda Studio, baixe o instalador da nova versão e mantenha as pastas já cadastradas para o programa e os dados. Suas gravações, presets e preferências ficam na pasta de dados. Uma atualização pode reutilizar o Electron já instalado. [Downloads oficiais](https://github.com/polalake98-alt/onda-studio/releases/latest)

### Desinstalar

Feche o programa e execute `Onda-Studio-Remover.exe`, disponível na pasta do programa e na release. A confirmação remove o programa e a pasta de dados do Onda, incluindo gravações, presets e exportações guardadas ali. Se quiser conservar gravações ou arquivos exportados, salve cópias fora dessa pasta antes de confirmar. [Baixar desinstalador](https://github.com/polalake98-alt/onda-studio/releases/latest/download/Onda-Studio-Remover.exe)

## Fazer a primeira gravação

1. Em **Estúdio**, escolha a entrada em **Monitoramento → Microfone**. Clique em **Testar entrada**, fale e confira o medidor **Entrada**.
2. Para ouvir seu microfone, conecte os fones e ligue **Ouvir ao vivo**. Escolha **Original** ou **Com filtros** em **Sinal nos fones** e ajuste o volume.
3. Abra **Filtros** abaixo de **Monitoramento**. **Voz natural** oferece um ponto de partida. **Voz em ambiente ruidoso** aplica mais redução de ruído e **Sem filtros** desativa o tratamento. Você pode ligar, desligar, ajustar e reordenar cada filtro. Use **Salvar preset** para guardar sua configuração.
4. Clique em **Iniciar gravação**. Use **Pausar** e **Retomar** quando precisar. **Finalizar gravação** salva a tomada na **Biblioteca**.

Os medidores comparam o sinal **Entrada** com o sinal **Após filtros**. O **Diagnóstico do sinal** estima o ruído de fundo quando há um trecho quieto e mostra leituras de nível, margem de pico e amostras no limite. Se a entrada atingir o limite, reduza o ganho do microfone na origem e teste novamente. **Faixas** exibe as formas de onda das gravações salvas e permite ouvi-las na régua de tempo.

## Ouvir, editar e exportar

Abra a **Biblioteca** e escolha **Ouvir e editar** na gravação. Você pode buscar, ordenar, renomear ou excluir as tomadas. No Windows, **Importar áudio** também adiciona um arquivo à Biblioteca.

1. Em **Encurtar pausas**, clique em **Detectar pausas**. **Duração mínima** define a menor pausa que será considerada e **Pausa mantida** indica o tempo a preservar. Use **Ajustes para microcortes** como ponto de partida para pausas curtas.
2. Arraste a agulha para ir a um instante exato. Arraste sobre a forma de onda ou preencha os tempos de início e fim para **Adicionar corte**. Revise a lista de cortes. Laranja indica uma pausa sugerida e rosa indica possível fala. Ajuste o trecho ou desmarque sua inclusão conforme a audição.
3. Compare **Sem cortes** e **Com cortes**. Em **Escuta**, selecione **Original** ou **Com filtros**. Os filtros da gravação podem ser ajustados no painel abaixo do editor. Os modos **RNNoise** e **Chuva** trabalham no tratamento final.
4. Use **Exportar WAV com cortes** para salvar os trechos aprovados. Com **Com filtros** selecionado, o WAV também inclui o tratamento. **Executar cortes** cria uma tomada editada na Biblioteca. Para manter a duração inteira, use **Baixar original** ou **Exportar sem cortes, com filtros**.

No Windows, a caixa de exportação sugere a pasta `Exportações` dentro da pasta de dados. Você pode escolher outro destino ao salvar.

## Personalizar o visual

Abra **Aparência** no cabeçalho. Selecione um preset visual ou escolha a cor de destaque, a cor do fundo e o estilo liso, gradiente ou grade. Use **Salvar preset visual** para reutilizar sua combinação e **Restaurar padrão** para voltar ao visual Onda.

## Usar a versão web

Baixe e extraia o ZIP da versão web. Abra o terminal na pasta que contém `index.html` e execute o comando abaixo com Python 3. Acesse `http://localhost:8000` e permita o uso do microfone ao iniciar o teste ou a gravação. Os dados da versão web ficam no perfil do navegador usado para abrir a página. [Baixar versão web](https://github.com/polalake98-alt/onda-studio/releases/latest/download/Onda-Studio-1.9.0-web.zip)

```sh
python -m http.server 8000 --bind 127.0.0.1
```

## Se a entrada ficar sem sinal

- No Windows, confira o dispositivo em **Configurações → Sistema → Som → Entrada** e a permissão para aplicativos desktop em **Privacidade e segurança → Microfone**.
- No Onda Studio, selecione o mesmo microfone em **Monitoramento** e clique em **Testar entrada**. No navegador, confira a permissão de microfone da página.
- Se o programa pedir a pasta de dados, conecte novamente a unidade onde ela foi criada durante a instalação.

O código próprio usa a licença MIT. As licenças dos componentes também estão disponíveis no Onda Studio em **Licenças e créditos**. [Licença MIT](../LICENSE) · [Componentes e versões](../dist/licencas/COMPONENTES.txt)
