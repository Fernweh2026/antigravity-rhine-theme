using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace AntigravityRhineLauncher
{
    internal static class Program
    {
        private static readonly string RhineDir = ResolveRhineDir();
        private static readonly string WatcherScript = Path.Combine(RhineDir, "watcher.mjs");
        private static readonly string ConfigPath = Path.Combine(RhineDir, "app", "config.json");
        private static readonly string MetaPath = Path.Combine(RhineDir, "watcher.meta.json");
        private static readonly string PathsJsonPath = Path.Combine(RhineDir, "launcher.paths.json");
        private static readonly string ElectronExe = Path.Combine(RhineDir, "node_modules", "electron", "dist", "electron.exe");

        [STAThread]
        private static int Main(string[] args)
        {
            string agyExe = ResolveAntigravityExe();
            string nodeExe = ResolveNodeExe();

            if (HasArg(args, "--check"))
            {
                Console.WriteLine("rhine_dir=" + RhineDir);
                Console.WriteLine("agy_exe=" + (agyExe ?? ""));
                Console.WriteLine("node_exe=" + (nodeExe ?? ""));
                Console.WriteLine("agy_exists=" + (!string.IsNullOrEmpty(agyExe) && File.Exists(agyExe)));
                Console.WriteLine("watcher_exists=" + File.Exists(WatcherScript));
                Console.WriteLine("node_exists=" + (!string.IsNullOrEmpty(nodeExe) && File.Exists(nodeExe)));
                Console.WriteLine("electron_exists=" + File.Exists(ElectronExe));
                Console.WriteLine("splash_enabled=" + IsSplashEnabled());
                Console.WriteLine("desktop_watcher_alive=" + IsDesktopWatcherAlive());
                bool ok = !string.IsNullOrEmpty(agyExe) && File.Exists(agyExe)
                    && File.Exists(WatcherScript)
                    && !string.IsNullOrEmpty(nodeExe) && File.Exists(nodeExe)
                    && File.Exists(ElectronExe);
                return ok ? 0 : 1;
            }

            Environment.SetEnvironmentVariable("ELECTRON_RUN_AS_NODE", null);

            if (HasArg(args, "--settings"))
            {
                return LaunchElectronSettings() ? 0 : 3;
            }

            if (string.IsNullOrEmpty(agyExe) || !File.Exists(agyExe))
            {
                return 2;
            }

            bool agyRunning = IsProcessRunning("Antigravity");
            bool splashEnabled = IsSplashEnabled();

            if (!agyRunning)
            {
                string watcherArgs = splashEnabled
                    ? Quote(WatcherScript) + " --replace --play-now"
                    : Quote(WatcherScript) + " --replace";
                StartHiddenNode(nodeExe, watcherArgs);
                if (splashEnabled)
                {
                    Thread.Sleep(180);
                }
            }
            else if (!IsDesktopWatcherAlive())
            {
                StartHiddenNode(nodeExe, Quote(WatcherScript) + " --replace");
            }

            LaunchAntigravity(agyExe, args);
            return 0;
        }

        private static bool HasArg(string[] args, string flag)
        {
            if (args == null) return false;
            for (int i = 0; i < args.Length; i++)
            {
                if (string.Equals(args[i], flag, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static string ResolveRhineDir()
        {
            string baseDir = (AppDomain.CurrentDomain.BaseDirectory ?? Environment.CurrentDirectory ?? ".").TrimEnd('\\', '/');
            if (File.Exists(Path.Combine(baseDir, "watcher.mjs"))) return baseDir;
            string cwd = (Environment.CurrentDirectory ?? ".").TrimEnd('\\', '/');
            if (File.Exists(Path.Combine(cwd, "watcher.mjs"))) return cwd;
            return baseDir;
        }

        private static string ReadPathHint(string key)
        {
            try
            {
                if (!File.Exists(PathsJsonPath)) return null;
                string raw = File.ReadAllText(PathsJsonPath, Encoding.UTF8);
                var m = Regex.Match(raw, "\"" + Regex.Escape(key) + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
                if (!m.Success) return null;
                return m.Groups[1].Value.Replace("\\\\", "\\").Replace("\\\"", "\"");
            }
            catch
            {
                return null;
            }
        }

        private static string FirstExisting(IEnumerable<string> candidates)
        {
            foreach (string raw in candidates)
            {
                if (string.IsNullOrEmpty(raw)) continue;
                string p = Environment.ExpandEnvironmentVariables(raw).Trim();
                if (p.Length > 0 && File.Exists(p)) return p;
            }
            return null;
        }

        private static string ResolveAntigravityExe()
        {
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string progFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string progFilesX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);

            var candidates = new List<string>
            {
                Environment.GetEnvironmentVariable("ANTIGRAVITY_EXE"),
                ReadPathHint("agyExe"),
                Path.Combine(localAppData, "Programs", "antigravity", "Antigravity.exe"),
                Path.Combine(localAppData, "Programs", "Antigravity", "Antigravity.exe"),
                Path.Combine(localAppData, "Antigravity", "Antigravity.exe"),
                Path.Combine(progFiles, "Antigravity", "Antigravity.exe"),
            };
            if (!string.IsNullOrEmpty(progFilesX86))
            {
                candidates.Add(Path.Combine(progFilesX86, "Antigravity", "Antigravity.exe"));
            }
            return FirstExisting(candidates);
        }

        private static string ResolveNodeExe()
        {
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string progFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string progFilesX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);

            var candidates = new List<string>
            {
                Environment.GetEnvironmentVariable("RHINE_NODE_EXE"),
                ReadPathHint("nodeExe"),
                Path.Combine(progFiles, "nodejs", "node.exe"),
                Path.Combine(localAppData, "Programs", "nodejs", "node.exe"),
            };
            if (!string.IsNullOrEmpty(progFilesX86))
            {
                candidates.Add(Path.Combine(progFilesX86, "nodejs", "node.exe"));
            }
            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
            string[] dirs = pathEnv.Split(new[] { Path.PathSeparator }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = 0; i < dirs.Length; i++)
            {
                string d = dirs[i].Trim().Trim('"');
                if (d.Length > 0) candidates.Add(Path.Combine(d, "node.exe"));
            }
            return FirstExisting(candidates);
        }

        private static bool LaunchElectronSettings()
        {
            try
            {
                if (!File.Exists(ElectronExe)) return false;
                var psi = new ProcessStartInfo();
                psi.FileName = ElectronExe;
                psi.Arguments = Quote(RhineDir) + " --settings";
                psi.WorkingDirectory = RhineDir;
                psi.UseShellExecute = false;
                Process.Start(psi);
                return true;
            }
            catch
            {
                return false;
            }
        }

        private static bool IsProcessRunning(string name)
        {
            var procs = Process.GetProcessesByName(name);
            bool any = procs.Length > 0;
            for (int i = 0; i < procs.Length; i++)
            {
                procs[i].Dispose();
            }
            return any;
        }

        private static bool IsSplashEnabled()
        {
            try
            {
                if (!File.Exists(ConfigPath)) return true;
                string raw = File.ReadAllText(ConfigPath, Encoding.UTF8);
                return !Regex.IsMatch(raw, "\"splashEnabled\"\\s*:\\s*false", RegexOptions.IgnoreCase);
            }
            catch
            {
                return true;
            }
        }

        private static bool IsDesktopWatcherAlive()
        {
            try
            {
                if (!File.Exists(MetaPath)) return false;
                string raw = File.ReadAllText(MetaPath, Encoding.UTF8);
                if (!Regex.IsMatch(raw, "\"origin\"\\s*:\\s*\"desktop\"", RegexOptions.IgnoreCase))
                {
                    return false;
                }
                var m = Regex.Match(raw, "\"pid\"\\s*:\\s*(\\d+)");
                if (!m.Success) return false;
                int pid;
                if (!int.TryParse(m.Groups[1].Value, out pid)) return false;
                using (var p = Process.GetProcessById(pid))
                {
                    return !p.HasExited && string.Equals(p.ProcessName, "node", StringComparison.OrdinalIgnoreCase);
                }
            }
            catch
            {
                return false;
            }
        }

        private static void StartHiddenNode(string nodeExe, string arguments)
        {
            try
            {
                if (string.IsNullOrEmpty(nodeExe) || !File.Exists(nodeExe) || !File.Exists(WatcherScript)) return;
                var psi = new ProcessStartInfo();
                psi.FileName = nodeExe;
                psi.Arguments = arguments;
                psi.WorkingDirectory = RhineDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                Process.Start(psi);
            }
            catch
            {
            }
        }

        private static void LaunchAntigravity(string agyExe, string[] args)
        {
            try
            {
                bool hasCdp = false;
                var sb = new StringBuilder();
                if (args != null)
                {
                    for (int i = 0; i < args.Length; i++)
                    {
                        string a = args[i] ?? string.Empty;
                        if (a.IndexOf("--remote-debugging-port", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            hasCdp = true;
                        }
                        if (sb.Length > 0) sb.Append(' ');
                        sb.Append(Quote(a));
                    }
                }
                if (!hasCdp)
                {
                    if (sb.Length > 0) sb.Append(' ');
                    sb.Append("--remote-debugging-port=0");
                }

                string agyDir = Path.GetDirectoryName(agyExe);
                var psi = new ProcessStartInfo();
                psi.FileName = agyExe;
                psi.Arguments = sb.ToString();
                psi.WorkingDirectory = (!string.IsNullOrEmpty(agyDir) && Directory.Exists(agyDir)) ? agyDir : RhineDir;
                psi.UseShellExecute = false;
                Process.Start(psi);
            }
            catch
            {
            }
        }

        private static string Quote(string a)
        {
            if (a == null) return "\"\"";
            if (a.Length > 0 && a.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return a;
            var sb = new StringBuilder();
            sb.Append('"');
            int backslashes = 0;
            for (int j = 0; j < a.Length; j++)
            {
                char c = a[j];
                if (c == '\\')
                {
                    backslashes++;
                }
                else if (c == '"')
                {
                    sb.Append('\\', backslashes * 2 + 1);
                    sb.Append('"');
                    backslashes = 0;
                }
                else
                {
                    if (backslashes > 0)
                    {
                        sb.Append('\\', backslashes);
                        backslashes = 0;
                    }
                    sb.Append(c);
                }
            }
            if (backslashes > 0)
            {
                sb.Append('\\', backslashes * 2);
            }
            sb.Append('"');
            return sb.ToString();
        }
    }
}
