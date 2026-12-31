; SAR Price + Family - Inno Setup 6
#define Ver "3.0.0"

[Setup]
AppId=SarPriceSteam
AppName=SAR Price + Family
AppVersion={#Ver}
VersionInfoVersion={#Ver}
VersionInfoProductVersion={#Ver}
AppPublisher=Ab0Majed
DefaultDirName={code:PluginDir}
UsePreviousAppDir=no
DisableWelcomePage=no
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
DirExistsWarning=no
; Steam's own folder is writable without admin; this also keeps Steam from restarting as admin
PrivilegesRequired=lowest
CloseApplications=no
OutputDir=.
OutputBaseFilename=SAR-Price-Setup
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\unins000.exe
WizardImageFile=side.bmp
WizardStyle=modern
Compression=lzma2
SolidCompression=yes

[LangOptions]
LanguageName=العربية
LanguageID=$0401
RightToLeft=yes

[Messages]
SetupWindowTitle=تثبيت %1
UninstallAppFullTitle=حذف %1
ButtonNext=التالي
ButtonBack=السابق
ButtonInstall=تثبيت
ButtonCancel=إلغاء
ButtonFinish=إنهاء
ButtonYes=نعم
ButtonNo=لا
ButtonOK=موافق
ClickNext=
WelcomeLabel1=‫أهلاً بك في [name]‬
WelcomeLabel2=‫إضافة لمتجر Steam:‬%n%n‫• تعرض السعر بعملتك جنب سعر الريجون‬%n‫• تعلّم ألعاب الفاملي وتنبهك قبل ما تشتريها‬%n‫• زر هدية لعروض الألعاب المجانية للاحتفاظ‬%n‫• تحديث الأسعار تلقائيًا وتنبيه عند توفر إصدار جديد‬%n%n‫لازم يكون عندك Millennium مثبّت.‬%n%n‫راح نسكّر Steam ونفتحه من جديد. إذا عندك لعبة شغّالة، احفظ تقدمك وسكّرها أول.‬
WizardPreparing=التجهيز
PreparingDesc=‫نجهّز لتركيب [name].‬
CannotContinue=ما نقدر نكمل. اضغط إلغاء للخروج.
WizardInstalling=جاري التركيب
InstallingLabel=‫انتظر شوي لين يخلص تركيب [name].‬
FinishedHeadingLabel=‫تم التركيب‬
FinishedLabel=‫افتح متجر Steam، ومن السهم تحت يمين اختر دولة حسابك وعملتك.‬
FinishedLabelNoIcons=‫افتح متجر Steam، ومن السهم تحت يمين اختر دولة حسابك وعملتك.‬
ClickFinish=اضغط إنهاء للخروج.
ExitSetupTitle=الخروج من التثبيت
ExitSetupMessage=‫التركيب ما خلص. متأكد تبي تطلع؟‬
StatusExtractFiles=ننسخ الملفات...
ConfirmUninstall=متأكد تبي تحذف %1؟
UninstalledAll=‫انحذفت %1. أعد تشغيل Steam عشان تختفي من المتجر.‬

[Files]
Source: "..\PLAYTIMES.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\plugin.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\backend\playtimes.tsv"; DestDir: "{app}\backend"; Flags: ignoreversion
Source: "..\backend\main.lua"; DestDir: "{app}\backend"; Flags: ignoreversion
Source: "Dist\index.js"; DestDir: "{app}\.millennium\Dist"; Flags: ignoreversion
Source: "Dist\webkit.js"; DestDir: "{app}\.millennium\Dist"; Flags: ignoreversion

[Run]
Filename: "{code:SteamExe}"; Description: "‫افتح Steam الحين‬"; Flags: postinstall nowait skipifsilent

[Code]
var
  Steam: String;
  Enabled: Boolean;

function PluginDir(Param: String): String;
begin
  Result := Steam + '\millennium\plugins\sar-price';
end;

function SteamExe(Param: String): String;
begin
  Result := Steam + '\steam.exe';
end;

function InitializeSetup(): Boolean;
var
  Code: Integer;
begin
  Result := False;
  if not RegQueryStringValue(HKCU, 'Software\Valve\Steam', 'SteamPath', Steam) then
    RegQueryStringValue(HKLM32, 'SOFTWARE\Valve\Steam', 'InstallPath', Steam);
  StringChangeEx(Steam, '/', '\', True);
  Steam := RemoveBackslashUnlessRoot(Steam);
  if (Steam = '') or not FileExists(SteamExe('')) then
  begin
    SuppressibleMsgBox('‫ما لقيت Steam على هذا الجهاز. ثبّته وسجّل دخولك، ثم شغّل هذا الملف مرة ثانية.‬', mbCriticalError, MB_OK, IDOK);
    Exit;
  end;
  if not FileExists(Steam + '\millennium\lib\millennium.hhx64.dll') then
  begin
    if SuppressibleMsgBox('‫الإضافة تحتاج Millennium، وما لقيته عندك (أو نسختك قديمة).‬' + #13#10#13#10 +
      '‫نفتح لك موقعه الرسمي؟ ثبّته، وافتح Steam مرة وحدة، ثم شغّل هذا الملف من جديد.‬',
      mbConfirmation, MB_YESNO, IDNO) = IDYES then
      ShellExec('open', 'https://steambrew.app', '', '', SW_SHOWNORMAL, ewNoWait, Code);
    Exit;
  end;
  Result := True;
end;

function SteamRunning(): Boolean;
var
  Code: Integer;
  ListFile: String;
  List: AnsiString;
begin
  Result := False;
  ListFile := ExpandConstant('{tmp}\running.txt');
  DeleteFile(ListFile);
  if Exec(ExpandConstant('{cmd}'), '/C tasklist /NH /FI "IMAGENAME eq steam.exe" > "' + ListFile + '"',
    '', SW_HIDE, ewWaitUntilTerminated, Code) and LoadStringFromFile(ListFile, List) then
    Result := Pos('steam.exe', Lowercase(String(List))) > 0;
end;

{ A non-empty result stops the installation before any file is touched. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Code, I: Integer;
begin
  Result := '';
  if not SteamRunning() then Exit;
  if SuppressibleMsgBox('‫الحين بنسكّر Steam عشان نركّب الإضافة، وبعدها نفتحه لك.‬' + #13#10#13#10 +
    '‫إذا عندك لعبة شغّالة أو تحميل، احفظ وسكّر أول. نكمل؟‬', mbConfirmation, MB_YESNO, IDYES) <> IDYES then
  begin
    Result := '‫ألغيت التركيب، وما تغيّر شي.‬';
    Exit;
  end;
  Exec(SteamExe(''), '-shutdown', '', SW_SHOWNORMAL, ewNoWait, Code);
  repeat
    for I := 1 to 40 do
    begin
      Sleep(1000);
      if not SteamRunning() then Exit;
    end;
  until SuppressibleMsgBox('‫Steam للحين شغّال. سكّره بنفسك من قائمة Steam ثم Exit، ثم اضغط إعادة المحاولة.‬',
    mbError, MB_RETRYCANCEL, IDCANCEL) <> IDRETRY;
  Result := '‫Steam ما تسكّر، وما تغيّر شي.‬';
end;

{ Adds "sar-price" to enabledPlugins in Millennium's config.json. The file is handled as raw
  bytes, so everything else in it stays exactly as it was. }
function EnablePlugin(): Boolean;
var
  FileName, List: String;
  Data: AnsiString;
  Name, Added: String;
  P, Start, Stop: Integer;
begin
  Result := False;
  FileName := Steam + '\millennium\config\config.json';
  if not LoadStringFromFile(FileName, Data) then Exit;
  Name := '"enabledPlugins"';
  P := Pos(AnsiString(Name), Data);
  if P = 0 then Exit;
  Start := P + Length(Name);
  while (Start <= Length(Data)) and (Data[Start] <> '[') do
  begin
    if (Ord(Data[Start]) > 32) and (Data[Start] <> ':') then Exit;
    Start := Start + 1;
  end;
  Stop := Start;
  while (Stop <= Length(Data)) and (Data[Stop] <> ']') do Stop := Stop + 1;
  if Stop > Length(Data) then Exit;
  List := String(Copy(Data, Start + 1, Stop - Start - 1));
  if Pos('"sar-price"', List) > 0 then
  begin
    Result := True;
    Exit;
  end;
  Added := '"sar-price"';
  if Pos('"', List) > 0 then Added := Added + ',';
  if not CopyFile(FileName, FileName + '.sar-backup', False) then Exit;
  Result := SaveStringToFile(FileName,
    Copy(Data, 1, Start) + AnsiString(Added) + Copy(Data, Start + 1, Length(Data)), False);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then Enabled := EnablePlugin();
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpWelcome then
    WizardForm.NextButton.Caption := SetupMessage(msgButtonInstall);
  if (CurPageID = wpFinished) and not Enabled then
    WizardForm.FinishedLabel.Caption := '‫الإضافة تركّبت، وباقي تفعّلها بنفسك:‬' + #13#10#13#10 +
      '‫افتح Steam، ثم إعدادات Millennium، ثم Plugins، وفعّل SAR Price + Family.‬';
end;

