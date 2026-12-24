Option Explicit
Dim Fso, ScriptDir, CmdPath, WshShell
Set Fso = CreateObject("Scripting.FileSystemObject")
ScriptDir = Fso.GetParentFolderName(WScript.ScriptFullName)
CmdPath = Fso.BuildPath(ScriptDir, "start-tradeview.cmd")
Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = Fso.GetParentFolderName(ScriptDir)
WshShell.Run """" & CmdPath & """", 0, False
