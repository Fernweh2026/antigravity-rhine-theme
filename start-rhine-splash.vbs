' Rhine Splash launcher (hidden): start the lightweight watcher in background.
' Resolves its own directory and locates Node.js dynamically with zero hardcoded paths.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")

repoDir = fso.GetParentFolderName(WScript.ScriptFullName)
watcherPath = fso.BuildPath(repoDir, "watcher.mjs")

nodeExe = ""
pf = sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\nodejs\node.exe"
pfx86 = sh.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\nodejs\node.exe"
localNode = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Programs\nodejs\node.exe"

If fso.FileExists(pf) Then
  nodeExe = pf
ElseIf fso.FileExists(localNode) Then
  nodeExe = localNode
ElseIf fso.FileExists(pfx86) Then
  nodeExe = pfx86
Else
  nodeExe = "node.exe"
End If

sh.CurrentDirectory = repoDir
sh.Run Chr(34) & nodeExe & Chr(34) & " " & Chr(34) & watcherPath & Chr(34) & " --replace", 0, False
