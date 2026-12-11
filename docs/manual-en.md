# Onda Studio user manual

Onda Studio records audio, lets you monitor your microphone with filters or in its original form, and organizes recordings in a library. You can review the waveform, shorten pauses, and export 24-bit WAV audio. The app uses Portuguese labels. This guide includes the exact labels to look for.

[Leia em português](manual-pt-br.md) · [Back to the project](../README.md)

## Install on Windows 11

You need 64-bit Windows 11 (x64), a local drive other than `C:` for the Onda folders, and an internet connection for the first installation. Connect a microphone if you plan to record. You can edit imported audio with your microphone turned off.

1. Open the latest release. Under **Assets**, download `Onda-Studio-Instalar.exe`. [Official downloads](https://github.com/polalake98-alt/onda-studio/releases/latest)
2. Run the downloaded file. Under **Pasta do programa** (Program folder), choose an empty folder such as `D:\Onda Studio`.
3. Under **Pasta de dados** (Data folder), choose another empty folder such as `D:\Onda Studio Dados`. Use two separate folders on the same drive or on different drives.
4. Wait for Setup to finish. The first installation downloads Electron from its official distribution and verifies the file's integrity.
5. Select **Sim** (Yes) when Setup asks **Abrir agora?** (Open now?). To open the app later, run `Onda Studio.exe` from the program folder.

To verify the installer before running it, use this PowerShell command in the download folder and compare the result with the SHA-256 shown on the release. [Download checksums](https://github.com/polalake98-alt/onda-studio/releases/latest)

```powershell
Get-FileHash .\Onda-Studio-Instalar.exe -Algorithm SHA256
```

### Update

Close Onda Studio, download the new installer, and keep the existing program and data folders. Your recordings, presets, and preferences are stored in the data folder. An update can reuse the installed copy of Electron. [Official downloads](https://github.com/polalake98-alt/onda-studio/releases/latest)

### Uninstall

Close the app and run `Onda-Studio-Remover.exe` from the program folder or from the release. Confirming removes the program and its data folder, including recordings, presets, and exported files stored there. To keep any recordings or exports, save copies outside that folder before confirming. [Download uninstaller](https://github.com/polalake98-alt/onda-studio/releases/latest/download/Onda-Studio-Remover.exe)

## Make your first recording

1. In **Estúdio** (Studio), choose an input under **Monitoramento → Microfone** (Monitoring → Microphone). Click **Testar entrada** (Test input), speak, and check the **Entrada** (Input) meter.
2. To hear your microphone, connect headphones and turn on **Ouvir ao vivo** (Live monitoring). Choose **Original** or **Com filtros** (With filters) under **Sinal nos fones** (Headphone signal) and adjust the volume.
3. Open **Filtros** (Filters) below Monitoring. **Voz natural** (Natural voice) is a starting point. **Voz em ambiente ruidoso** uses stronger noise reduction, and **Sem filtros** turns processing off. You can toggle, adjust, and reorder each filter. Use **Salvar preset** (Save preset) to keep your settings.
4. Click **Iniciar gravação** (Start recording). Use **Pausar** (Pause) and **Retomar** (Resume) as needed. **Finalizar gravação** (Finish recording) saves the take in **Biblioteca** (Library).

The meters compare the **Entrada** (Input) and **Após filtros** (After filters) signals. **Diagnóstico do sinal** (Signal diagnostics) estimates background noise when a quiet section is available. It also shows level, peak headroom, and samples at the limit. If the input reaches the limit, reduce the microphone gain at the source and test it again. **Faixas** (Tracks) displays waveforms for saved recordings and lets you listen along the timeline.

## Listen, edit, and export

Open **Biblioteca** (Library) and select **Ouvir e editar** (Listen and edit) on a recording. You can search, sort, rename, and delete takes. On Windows, **Importar áudio** (Import audio) also adds an existing file to the library.

1. Under **Encurtar pausas** (Shorten pauses), click **Detectar pausas** (Detect pauses). **Duração mínima** sets the shortest pause to consider, and **Pausa mantida** sets how much of it to keep. **Ajustes para microcortes** gives you a starting point for short pauses.
2. Drag the playhead to go to an exact point. Drag across the waveform or enter the start and end times to **Adicionar corte** (Add cut). Review the cut list. Orange indicates a suggested pause and pink indicates possible speech. Adjust the region or deselect the cut after listening.
3. Compare **Sem cortes** (Without cuts) and **Com cortes** (With cuts). Under **Escuta** (Listen), choose **Original** or **Com filtros** (With filters). The panel below the editor lets you adjust the recording's filters. **RNNoise** and **Chuva** (Rain) run during final processing.
4. Choose **Exportar WAV com cortes** (Export WAV with cuts) to render the approved edits. With **Com filtros** selected, the WAV also includes the processing. **Executar cortes** (Apply cuts) creates an edited take in the library. To keep the full duration, use **Baixar original** (Download original) or **Exportar sem cortes, com filtros** (Export with filters and without cuts).

On Windows, the export dialog suggests the `Exportações` folder inside the data folder. You can choose a different destination when saving.

## Customize the appearance

Open **Aparência** (Appearance) in the header. Pick a visual preset or choose the accent color, background color, and a solid, gradient, or grid background. Use **Salvar preset visual** (Save visual preset) to reuse your settings and **Restaurar padrão** (Restore default) to return to the Onda theme.

## Use the web version

Download and extract the web edition ZIP. Open a terminal in the folder containing `index.html` and run the command below with Python 3. Visit `http://localhost:8000` and allow microphone access when you start a test or recording. The web version stores your data in the browser profile used to open the page. [Download web edition](https://github.com/polalake98-alt/onda-studio/releases/latest/download/Onda-Studio-1.9.0-web.zip)

```sh
python -m http.server 8000 --bind 127.0.0.1
```

## If the input meter shows no signal

- On Windows, check your device in **Settings → System → Sound → Input** and desktop microphone access in **Privacy & security → Microphone**.
- In Onda Studio, choose the same microphone in **Monitoramento** (Monitoring) and click **Testar entrada** (Test input). In a browser, check the page's microphone permission.
- If the app asks for the data folder, reconnect the drive you chose during installation.

Onda Studio's own code uses the MIT license. Component licenses are also available in the app under **Licenças e créditos** (Licenses and credits). [MIT license](../LICENSE) · [Components and versions](../dist/licencas/COMPONENTES.txt)
