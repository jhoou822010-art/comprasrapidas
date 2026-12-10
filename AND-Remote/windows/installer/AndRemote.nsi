; Instalador do AND Remote Desktop (NSIS 3). Compila no Windows ou no Linux:
;   makensis -DVERSION=1.0.0 -DSRCDIR=<pasta com AndRemote.exe> -DOUTFILE=<saida.exe> AndRemote.nsi
Unicode true
SetCompressor /SOLID lzma
RequestExecutionLevel admin

!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!ifndef SRCDIR
  !define SRCDIR "..\..\dist\windows"
!endif
!ifndef OUTFILE
  !define OUTFILE "..\..\dist\AND-Remote-Desktop-Setup-${VERSION}.exe"
!endif

!define APPNAME "AND Remote"
!define EXE "AndRemote.exe"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AND Remote"
!define PORT 47800

Name "${APPNAME} Desktop ${VERSION}"
OutFile "${OUTFILE}"
InstallDir "$PROGRAMFILES64\AND Remote"
InstallDirRegKey HKLM "${UNINST_KEY}" "InstallLocation"
BrandingText "AND Remote"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1046 "ProductName" "AND Remote Desktop"
VIAddVersionKey /LANG=1046 "FileDescription" "Instalador do AND Remote Desktop"
VIAddVersionKey /LANG=1046 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1046 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1046 "LegalCopyright" "AND Remote"

!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"

!define MUI_ICON "..\src\AndRemote.Desktop\Resources\app.ico"
!define MUI_UNICON "..\src\AndRemote.Desktop\Resources\app.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir o AND Remote agora"
!define MUI_COMPONENTSPAGE_NODESC

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "O AND Remote Desktop requer Windows 10 ou 11 de 64 bits."
    Abort
  ${EndIf}
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "O AND Remote Desktop requer Windows 10 ou 11."
    Abort
  ${EndIf}
  SetRegView 64
FunctionEnd

Section "AND Remote Desktop (obrigatório)" SecMain
  SectionIn RO
  ; Fecha uma versão em execução para poder atualizar o arquivo.
  nsExec::Exec 'taskkill /F /IM ${EXE}'
  Sleep 500
  SetOutPath "$INSTDIR"
  File "${SRCDIR}\${EXE}"
  File "/oname=LEIA-ME.txt" "LEIA-ME.txt"
  WriteUninstaller "$INSTDIR\Desinstalar.exe"

  CreateDirectory "$SMPROGRAMS\AND Remote"
  CreateShortcut "$SMPROGRAMS\AND Remote\AND Remote.lnk" "$INSTDIR\${EXE}"
  CreateShortcut "$SMPROGRAMS\AND Remote\Desinstalar AND Remote.lnk" "$INSTDIR\Desinstalar.exe"

  ; Firewall: somente redes PRIVADAS e somente a sub-rede local. Nenhuma porta é aberta para a internet.
  nsExec::Exec 'netsh advfirewall firewall delete rule name="AND Remote (TCP)"'
  nsExec::Exec 'netsh advfirewall firewall delete rule name="AND Remote (mDNS)"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="AND Remote (TCP)" dir=in action=allow program="$INSTDIR\${EXE}" enable=yes profile=private remoteip=localsubnet protocol=TCP localport=${PORT}'
  nsExec::Exec 'netsh advfirewall firewall add rule name="AND Remote (mDNS)" dir=in action=allow program="$INSTDIR\${EXE}" enable=yes profile=private remoteip=localsubnet protocol=UDP localport=5353'

  WriteRegStr HKLM "${UNINST_KEY}" "DisplayName" "AND Remote Desktop"
  WriteRegStr HKLM "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${UNINST_KEY}" "Publisher" "AND Remote"
  WriteRegStr HKLM "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${EXE}"
  WriteRegStr HKLM "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegDWORD HKLM "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINST_KEY}" "NoRepair" 1
SectionEnd

Section "Atalho na área de trabalho" SecDesktop
  CreateShortcut "$DESKTOP\AND Remote.lnk" "$INSTDIR\${EXE}"
SectionEnd

; Desmarcado por padrão: só inicia com o Windows se o usuário escolher (também ajustável no menu do ícone).
Section /o "Iniciar com o Windows" SecStartup
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "AND Remote" '"$INSTDIR\${EXE}" --startup'
SectionEnd

Section "Uninstall"
  SetRegView 64
  nsExec::Exec 'taskkill /F /IM ${EXE}'
  Sleep 500
  nsExec::Exec 'netsh advfirewall firewall delete rule name="AND Remote (TCP)"'
  nsExec::Exec 'netsh advfirewall firewall delete rule name="AND Remote (mDNS)"'
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "AND Remote"
  Delete "$INSTDIR\${EXE}"
  Delete "$INSTDIR\LEIA-ME.txt"
  Delete "$INSTDIR\Desinstalar.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\AND Remote\AND Remote.lnk"
  Delete "$SMPROGRAMS\AND Remote\Desinstalar AND Remote.lnk"
  RMDir "$SMPROGRAMS\AND Remote"
  Delete "$DESKTOP\AND Remote.lnk"
  DeleteRegKey HKLM "${UNINST_KEY}"
  MessageBox MB_YESNO|MB_ICONQUESTION "Remover também os dispositivos pareados, a identidade deste computador e os registros?$\r$\n$\r$\n(Escolha Não se for reinstalar e quiser manter os celulares pareados.)" /SD IDNO IDNO keep
    RMDir /r "$APPDATA\AND Remote"
    RMDir /r "$LOCALAPPDATA\AND Remote"
  keep:
SectionEnd
