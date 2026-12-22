' Starts the local 42 Profile Hover server (if not already running) and opens Chrome.
' Use this as your Chrome shortcut to launch the server automatically at Chrome startup.
Option Explicit

Dim fso, shell, scriptDir, serverScript, chromePath, candidates, candidate, args, i
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
serverScript = fso.BuildPath(fso.GetParentFolderName(scriptDir), "local-server.mjs")

' Start local server hidden (exits immediately if already running on the port)
shell.Run "node """ & serverScript & """ --quiet-if-running", 0, False

' Locate Chrome on Windows
candidates = Array( _
  shell.ExpandEnvironmentStrings("%ProgramFiles%\Google\Chrome\Application\chrome.exe"), _
  shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"), _
  shell.ExpandEnvironmentStrings("%LocalAppData%\Google\Chrome\Application\chrome.exe") _
)

chromePath = ""
For Each candidate In candidates
  If fso.FileExists(candidate) Then
    chromePath = candidate
    Exit For
  End If
Next

args = ""
For i = 0 To WScript.Arguments.Count - 1
  args = args & " """ & WScript.Arguments(i) & """"
Next

If chromePath <> "" Then
  shell.Run """" & chromePath & """" & args, 1, False
Else
  shell.Run "chrome" & args, 1, False
End If
