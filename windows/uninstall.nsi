!include "common.nsh"
!include "legacy-cleanup.nsh"
Name "Remover Onda Studio"
OutFile "Onda-Studio-Remover.exe"
VIAddVersionKey "FileDescription" "Desinstalador do Onda Studio"
ReserveFile "payload\app\renderer\licencas\MIT.txt"
ReserveFile "payload\app\renderer\licencas\NSIS.txt"
Page instfiles
Var ProgramDir
Var DataDir

Function .onInit
  ReadRegStr $ProgramDir HKCU "${REG}" "Programa"
  ReadRegStr $DataDir HKCU "${REG}" "Dados"
  ${If} $ProgramDir == ""
    MessageBox MB_ICONINFORMATION "O Onda Studio não está instalado para este usuário."
    Abort
  ${EndIf}
  MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONEXCLAMATION "Remover o programa e os dados do Onda em $DataDir? Feche o Onda Studio. Gravações, presets e exportações nessa pasta serão apagados." IDYES +2
  Abort
FunctionEnd

Function RemoveOwnedTree
  Exch $0
  Push $1
  Push $2
  Push $3
  Push $4
  StrCpy $2 ""
  FindFirst $1 $2 "$0\*"
  loop:
    StrCmp $2 "" end
    StrCmp $2 "." next
    StrCmp $2 ".." next
    StrCpy $3 "$0\$2"
    System::Call 'kernel32::GetFileAttributesW(w r3)i.r4'
    ${If} $4 != -1
      IntOp $4 $4 & 0x410
      ${If} $4 == 0x410
        RMDir /REBOOTOK "$3"
      ${ElseIf} $4 == 0x10
        Push $3
        Call RemoveOwnedTree
      ${Else}
        Delete /REBOOTOK "$3"
      ${EndIf}
    ${EndIf}
  next:
    FindNext $1 $2
    Goto loop
  end:
    FindClose $1
    RMDir /REBOOTOK "$0"
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Pop $0
FunctionEnd

Section
  IfFileExists "$ProgramDir\.onda-program" +3 0
  MessageBox MB_ICONSTOP "Conecte o disco do programa e tente novamente."
  Abort
  IfFileExists "$DataDir\.onda-storage" +3 0
  MessageBox MB_ICONSTOP "Conecte o disco dos dados e tente novamente."
  Abort
  Push $ProgramDir
  Call CheckParents
  Push $DataDir
  Call CheckParents
  StrCpy $INSTDIR $ProgramDir
  Call RemoveLegacyIntegration
  Push $DataDir
  Call RemoveOwnedTree
  Push $ProgramDir
  Call RemoveOwnedTree
  ${IfNot} ${RebootFlag}
    ${If} ${FileExists} "$ProgramDir\*.*"
    ${OrIf} ${FileExists} "$DataDir\*.*"
      MessageBox MB_ICONSTOP "Não foi possível concluir a limpeza. Feche o Onda Studio e tente novamente."
      Abort
    ${EndIf}
  ${EndIf}
  DeleteRegKey HKCU "${REG}"
  DeleteRegKey HKCU "${UNREG}"
  ${If} ${RebootFlag}
    MessageBox MB_ICONINFORMATION "A remoção será concluída após reiniciar."
  ${Else}
    MessageBox MB_ICONINFORMATION "O Onda Studio e os dados da instalação foram removidos."
  ${EndIf}
SectionEnd
