' Starts store\server\local-server.mjs silently in the background on Windows.
' Safe to run multiple times: exits quietly if port 8787 is already listening.
Option Explicit

Dim fso, shell, scriptDir, serverScript, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
serverScript = fso.BuildPath(fso.GetParentFolderName(scriptDir), "local-server.mjs")

cmd = "node """ & serverScript & """ --quiet-if-running"
shell.Run cmd, 0, False
