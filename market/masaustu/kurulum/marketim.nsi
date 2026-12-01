; Marketim — Windows kurulum betiği (yönetici izni gerektirmez)
Unicode true
!include "MUI2.nsh"

Name "Marketim"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\Marketim"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "Marketim Programı"

!define MUI_FINISHPAGE_RUN "$INSTDIR\Marketim.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Marketim'i şimdi başlat"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Turkish"

Section "Install"
  SetOutPath "$INSTDIR"
  File /r "${SRCDIR}\*.*"
  WriteUninstaller "$INSTDIR\Kaldir.exe"
  CreateShortCut "$DESKTOP\Marketim.lnk" "$INSTDIR\Marketim.exe"
  CreateDirectory "$SMPROGRAMS\Marketim"
  CreateShortCut "$SMPROGRAMS\Marketim\Marketim.lnk" "$INSTDIR\Marketim.exe"
  CreateShortCut "$SMPROGRAMS\Marketim\Marketim'i Kaldır.lnk" "$INSTDIR\Kaldir.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Marketim" "DisplayName" "Marketim"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Marketim" "UninstallString" "$INSTDIR\Kaldir.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Marketim" "DisplayIcon" "$INSTDIR\Marketim.exe"
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\Marketim.lnk"
  RMDir /r "$SMPROGRAMS\Marketim"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Marketim"
  RMDir /r "$INSTDIR"
SectionEnd
