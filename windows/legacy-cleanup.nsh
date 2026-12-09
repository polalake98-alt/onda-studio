; This migration only removes files shipped with old Onda integrations.
!macro RemoveOwnedSubdirectory parent child file
  StrCpy $R3 "$R0\${child}"
  System::Call 'kernel32::GetFileAttributesW(w R3)i.R4'
  ${If} $R4 != -1
    IntOp $R4 $R4 & 0x400
    ${If} $R4 == 0
      Delete "$R3\${file}"
    ${EndIf}
    RMDir "$R3"
  ${EndIf}
!macroend

Function RemoveLegacyFolder
  Exch $R0
  Push $R1
  Push $R2
  Push $R3
  Push $R4
  System::Call 'kernel32::GetFileAttributesW(w R0)i.R1'
  ${If} $R1 != -1
    ${GetParent} "$R0" $R3
    Push $R3
    Call CheckParents
    IntOp $R2 $R1 & 0x400
    ${If} $R2 == 0
      Delete "$R0\index.html"
      Delete "$R0\panel.js"
      Delete "$R0\dsp.js"
      Delete "$R0\pauses-dsp.js"
      Delete "$R0\host.jsx"
      Delete "$R0\mimetype"
      !insertmacro RemoveOwnedSubdirectory "$R0" "CSXS" "manifest.xml"
      !insertmacro RemoveOwnedSubdirectory "$R0" "META-INF" "signatures.xml"
    ${EndIf}
    RMDir "$R0"
    System::Call 'kernel32::GetFileAttributesW(w R0)i.R1'
    ${If} $R1 != -1
      MessageBox MB_ICONSTOP "Não foi possível remover os arquivos antigos do Onda em $R0. Feche os aplicativos que usam essa pasta. Se ela contiver arquivos adicionais, guarde-os em outro local antes de tentar novamente."
      Abort
    ${EndIf}
  ${EndIf}
  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R1
  Pop $R0
FunctionEnd

Function RemoveLegacyIntegration
  Push "$APPDATA\Adobe\CEP\extensions\com.ondastudio.pauses"
  Call RemoveLegacyFolder
  Push "$INSTDIR\resources\premiere-panel"
  Call RemoveLegacyFolder
  Push "$INSTDIR\resources\premiere-panel.onda-update"
  Call RemoveLegacyFolder
  Push "$INSTDIR\resources\premiere-panel.onda-backup"
  Call RemoveLegacyFolder
  Delete "$INSTDIR\resources\app\preload.cjs"
  Delete "$INSTDIR\Onda-Studio-Corrigir-Premiere.exe"
FunctionEnd
