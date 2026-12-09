!include "common.nsh"
!include "legacy-cleanup.nsh"
!include "x64.nsh"
Name "Onda Studio"
OutFile "Onda-Studio-Instalar.exe"
InstallDir "D:\Onda Studio"
BrandingText "Onda Studio — Windows 11 x64"
VIAddVersionKey "FileDescription" "Instalador do Onda Studio"
Var DataDir

PageEx directory
  DirText "Escolha a pasta do programa em uma unidade diferente de C:." "Pasta do programa" "Procurar" "Escolha a pasta do programa"
  PageCallbacks "" "" CheckProgram
PageExEnd
PageEx directory
  DirVar $DataDir
  DirText "Escolha outra pasta, fora de C:, para gravações, presets e exportações." "Pasta de dados" "Procurar" "Escolha a pasta de dados"
  PageCallbacks "" "" CheckData
PageExEnd
Page instfiles

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Este instalador precisa de Windows de 64 bits."
    Abort
  ${EndIf}
  StrCpy $DataDir "D:\Onda Studio Dados"
  ReadRegStr $0 HKCU "${REG}" "Programa"
  ReadRegStr $1 HKCU "${REG}" "Dados"
  ${If} $0 != ""
    StrCpy $INSTDIR $0
    StrCpy $DataDir $1
  ${EndIf}
FunctionEnd

Function ValidateFolder
  ${GetRoot} "$0" $3
  StrCpy $4 $3 1 1
  ${If} $3 == ""
  ${OrIf} $4 != ":"
  ${OrIf} $3 == "C:"
  ${OrIf} $0 == "$3\"
    MessageBox MB_ICONEXCLAMATION "Escolha uma pasta em uma unidade local diferente de C:."
    Abort
  ${EndIf}
  System::Call 'kernel32::GetDriveTypeW(w "$3\")i.r4'
  ${If} $4 != 2
  ${AndIf} $4 != 3
    MessageBox MB_ICONEXCLAMATION "A unidade escolhida não está disponível ou não é local."
    Abort
  ${EndIf}
  Push $0
  Call CheckParents
FunctionEnd

Function CheckEmpty
  StrCpy $6 ""
  FindFirst $5 $6 "$0\*"
  loop:
    StrCmp $6 "" empty
    StrCmp $6 "." next
    StrCmp $6 ".." next
    FindClose $5
    MessageBox MB_ICONEXCLAMATION "Escolha uma pasta vazia: $0"
    Abort
  next:
    FindNext $5 $6
    Goto loop
  empty:
    FindClose $5
FunctionEnd

Function CheckProgram
  GetFullPathName $INSTDIR "$INSTDIR"
  StrCpy $0 $INSTDIR
  Call ValidateFolder
  ReadRegStr $1 HKCU "${REG}" "Programa"
  ${If} $1 != ""
  ${AndIf} $1 != $INSTDIR
    MessageBox MB_ICONEXCLAMATION "Remova a instalação anterior antes de mudar a pasta."
    Abort
  ${EndIf}
  IfFileExists "$INSTDIR\.onda-program" +2 0
  Call CheckEmpty
FunctionEnd

Function CheckData
  GetFullPathName $DataDir "$DataDir"
  StrCpy $0 $DataDir
  Call ValidateFolder
  StrLen $1 "$INSTDIR\"
  StrCpy $2 "$DataDir\" $1
  StrLen $3 "$DataDir\"
  StrCpy $4 "$INSTDIR\" $3
  ${If} $2 == "$INSTDIR\"
  ${OrIf} $4 == "$DataDir\"
    MessageBox MB_ICONEXCLAMATION "Escolha duas pastas separadas, sem colocar uma dentro da outra."
    Abort
  ${EndIf}
  ReadRegStr $1 HKCU "${REG}" "Dados"
  ${If} $1 != ""
  ${AndIf} $1 != $DataDir
    MessageBox MB_ICONEXCLAMATION "Remova a instalação anterior antes de mudar a pasta de dados."
    Abort
  ${EndIf}
  IfFileExists "$DataDir\.onda-storage" +2 0
  Call CheckEmpty
FunctionEnd

Section
  Call CheckProgram
  Call CheckData
  SetOutPath "$INSTDIR"
  IfFileExists "$INSTDIR\.onda-program" 0 downloadRuntime
  IfFileExists "$INSTDIR\Onda Studio.exe" 0 downloadRuntime
  IfFileExists "$INSTDIR\ffmpeg.dll" 0 downloadRuntime
  IfFileExists "$INSTDIR\resources.pak" runtimeReady 0
  downloadRuntime:
  DetailPrint "Baixando e verificando o componente Electron..."
  ClearErrors
  StrCpy $0 -1
  ExecWait `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "$$ErrorActionPreference='Stop'; $$zip=Join-Path (Get-Location).Path '.onda-electron.zip'; try { $$ProgressPreference='SilentlyContinue'; Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/electron/electron/releases/download/v41.5.2/electron-v41.5.2-win32-x64.zip' -OutFile $$zip; if ((Get-FileHash -Algorithm SHA256 -LiteralPath $$zip).Hash -ne 'a68988f384e3558d55c5e45be9991e711cba9d42956926b6a88605b4dfe5ce83') { throw 'SHA256 invalido' }; Expand-Archive -LiteralPath $$zip -DestinationPath (Get-Location).Path -Force; Move-Item -LiteralPath 'electron.exe' -Destination 'Onda Studio.exe' -Force } finally { if (Test-Path -LiteralPath $$zip) { Remove-Item -LiteralPath $$zip -Force } }"` $0
  ${If} $0 != 0
  ${OrIf} ${Errors}
    MessageBox MB_ICONSTOP "Não foi possível baixar e verificar o Electron."
    Abort
  ${EndIf}
  runtimeReady:
  Push "$INSTDIR\resources"
  Call CheckParents
  Call RemoveLegacyIntegration
  SetOutPath "$INSTDIR\resources"
  ClearErrors
  File /r "payload\app"
  IfErrors failed
  SetOutPath "$INSTDIR"
  File "Onda-Studio-Remover.exe"
  FileOpen $0 "$INSTDIR\.onda-program" w
  IfErrors failed
  FileWrite $0 "Onda Studio"
  FileClose $0
  SetOutPath "$DataDir"
  FileOpen $0 "$DataDir\.onda-storage" w
  IfErrors failed
  FileWrite $0 "Onda Studio"
  FileClose $0
  FileOpen $0 "$INSTDIR\resources\onda-data.txt" w
  IfErrors failed
  FileWriteUTF16LE $0 "$DataDir"
  FileClose $0
  WriteRegStr HKCU "${REG}" "Programa" "$INSTDIR"
  WriteRegStr HKCU "${REG}" "Dados" "$DataDir"
  WriteRegStr HKCU "${UNREG}" "DisplayName" "Onda Studio"
  WriteRegStr HKCU "${UNREG}" "DisplayVersion" "${ONDA_VERSION}"
  WriteRegStr HKCU "${UNREG}" "Publisher" "Suntnil"
  WriteRegStr HKCU "${UNREG}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNREG}" "UninstallString" '"$INSTDIR\Onda-Studio-Remover.exe"'
  WriteRegDWORD HKCU "${UNREG}" "NoModify" 1
  WriteRegDWORD HKCU "${UNREG}" "NoRepair" 1
  MessageBox MB_YESNO|MB_ICONQUESTION "Onda Studio instalado. Abrir agora?" IDNO done
  ExecShell "open" "$INSTDIR\Onda Studio.exe"
  Goto done
  failed:
  MessageBox MB_ICONSTOP "Não foi possível gravar as configurações nas pastas escolhidas."
  Abort
  done:
SectionEnd
