Unicode true
Target amd64-unicode
!define N "06lt4 Client"
!define V "2.2.2"
!define U "Software\Microsoft\Windows\CurrentVersion\Uninstall\06lt4Client"
Name "${N}"
OutFile "06lt4-Client-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\${N}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "${N} ${V}"
VIProductVersion "2.2.2.0"
VIAddVersionKey "ProductName" "${N}"
VIAddVersionKey "FileDescription" "${N} Installation"
VIAddVersionKey "FileVersion" "${V}"
VIAddVersionKey "ProductVersion" "${V}"
VIAddVersionKey "CompanyName" "06lt4"
VIAddVersionKey "LegalCopyright" ""
!include MUI2.nsh
!include LogicLib.nsh
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "Fertig"
AutoCloseWindow true
ShowInstDetails nevershow
ShowUninstDetails nevershow
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "German"

!macro Zu P
  ${Do}
    ${IfNot} ${FileExists} "$INSTDIR\${N}.exe"
      ${ExitDo}
    ${EndIf}
    ClearErrors
    FileOpen $0 "$INSTDIR\${N}.exe" a
    ${IfNot} ${Errors}
      FileClose $0
      ${ExitDo}
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONINFORMATION "Der ${N} ist noch offen. Bitte schließe ihn und klick dann auf Wiederholen." /SD IDCANCEL IDRETRY +2
    Abort
  ${Loop}
!macroend

Section
  !insertmacro Zu i
  RMDir /r "$INSTDIR\resources\app"
  SetOutPath "$INSTDIR"
  File /r "06lt4 Client/*"
  WriteUninstaller "$INSTDIR\Deinstallieren.exe"
  CreateShortCut "$DESKTOP\${N}.lnk" "$INSTDIR\${N}.exe"
  CreateShortCut "$SMPROGRAMS\${N}.lnk" "$INSTDIR\${N}.exe"
  WriteRegStr HKCU "${U}" "DisplayName" "${N}"
  WriteRegStr HKCU "${U}" "DisplayVersion" "${V}"
  WriteRegStr HKCU "${U}" "Publisher" "06lt4"
  WriteRegStr HKCU "${U}" "DisplayIcon" "$INSTDIR\${N}.exe"
  WriteRegStr HKCU "${U}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${U}" "UninstallString" '"$INSTDIR\Deinstallieren.exe"'
  WriteRegDWORD HKCU "${U}" "NoModify" 1
  WriteRegDWORD HKCU "${U}" "NoRepair" 1
  SectionGetSize 0 $0
  WriteRegDWORD HKCU "${U}" "EstimatedSize" $0
SectionEnd

Function .onInstSuccess
  IfSilent +2
  Exec '"$INSTDIR\${N}.exe"'
FunctionEnd

Section "Uninstall"
  ; Nur löschen, wenn dies wirklich der Programmordner ist. Profile und Welten in %APPDATA%\.06lt4 bleiben.
  ${IfNot} ${FileExists} "$INSTDIR\${N}.exe"
    Abort
  ${EndIf}
  !insertmacro Zu u
  Delete "$DESKTOP\${N}.lnk"
  Delete "$SMPROGRAMS\${N}.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${U}"
SectionEnd
