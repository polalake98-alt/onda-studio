Unicode true
RequestExecutionLevel user
SetCompressor /SOLID lzma
!ifndef ONDA_VERSION
  !define ONDA_VERSION "1.9.0"
!endif
VIProductVersion "${ONDA_VERSION}.0"
VIAddVersionKey "ProductVersion" "${ONDA_VERSION}"
VIAddVersionKey "FileVersion" "${ONDA_VERSION}"
VIAddVersionKey "ProductName" "Onda Studio"
VIAddVersionKey "LegalCopyright" "Copyright (c) 2026 Suntnil"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!define REG "Software\Onda Studio"
!define UNREG "Software\Microsoft\Windows\CurrentVersion\Uninstall\Onda Studio"
Function CheckParents
  Exch $0
  Push $1
  Push $2
  StrCpy $1 $0
  loop:
    System::Call 'kernel32::GetFileAttributesW(w r1)i.r2'
    ${If} $2 != -1
      IntOp $2 $2 & 0x400
      ${If} $2 != 0
        MessageBox MB_ICONSTOP "Escolha uma pasta sem atalhos ou junções: $1"
        Abort
      ${EndIf}
    ${EndIf}
    ${GetParent} "$1" $2
    ${If} $2 != ""
    ${AndIf} $2 != $1
      StrCpy $1 $2
      Goto loop
    ${EndIf}
  Pop $2
  Pop $1
  Pop $0
FunctionEnd
