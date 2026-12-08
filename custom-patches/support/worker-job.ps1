param([Parameter(Mandatory=$true)][ValidateSet('hold','launch')][string]$Mode)
$ErrorActionPreference = 'Stop'
$jobName = [Environment]::GetEnvironmentVariable('_AGY_WORKER_JOB')
$launchJson = [Environment]::GetEnvironmentVariable('_AGY_WORKER_LAUNCH')
[Environment]::SetEnvironmentVariable('_AGY_WORKER_JOB', $null)
[Environment]::SetEnvironmentVariable('_AGY_WORKER_LAUNCH', $null)

try {
  Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

public static class AgyWorkerJob {
    [StructLayout(LayoutKind.Sequential)]
    struct BasicLimits {
        public long PerProcessUserTime, PerJobUserTime;
        public uint Flags;
        public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass, SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct IoCounters {
        public ulong Reads, Writes, Other, ReadBytes, WriteBytes, OtherBytes;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Limits {
        public BasicLimits Basic;
        public IoCounters Io;
        public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Accounting {
        public long TotalUserTime, TotalKernelTime, ThisPeriodUserTime, ThisPeriodKernelTime;
        public uint PageFaults, TotalProcesses, ActiveProcesses, TerminatedProcesses;
    }
    sealed class JobHandle : SafeHandleZeroOrMinusOneIsInvalid {
        public JobHandle() : base(true) {}
        protected override bool ReleaseHandle() { return CloseHandle(handle); }
    }
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern JobHandle CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern JobHandle OpenJobObject(uint access, bool inherit, string name);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetInformationJobObject(JobHandle job, int kind, ref Limits limits, uint size);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool QueryInformationJobObject(JobHandle job, int kind, out Accounting accounting, uint size, IntPtr returnLength);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool TerminateJobObject(JobHandle job, uint exitCode);
    [StructLayout(LayoutKind.Sequential)]
    struct StartupInfo {
        public int Size;
        public IntPtr Reserved, Desktop, Title;
        public uint X, Y, Width, Height, CharsX, CharsY, Fill, Flags;
        public ushort Show, ReservedSize;
        public IntPtr ReservedData, Input, Output, Error;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct StartupInfoEx {
        public StartupInfo Info;
        public IntPtr Attributes;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct ProcessInfo {
        public IntPtr Process, Thread;
        public uint ProcessId, ThreadId;
    }
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr GetStdHandle(int id);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool DuplicateHandle(IntPtr sourceProcess, IntPtr source, IntPtr targetProcess, out IntPtr target, uint access, bool inherit, uint flags);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute, IntPtr value, IntPtr size, IntPtr previous, IntPtr returned);
    [DllImport("kernel32.dll")] static extern void DeleteProcThreadAttributeList(IntPtr list);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool CreateProcessW(
        string application, StringBuilder command, IntPtr processSecurity, IntPtr threadSecurity, bool inherit,
        uint flags, IntPtr environment, string directory, ref StartupInfoEx startup, out ProcessInfo process);
    [DllImport("kernel32.dll", SetLastError=true)] static extern uint WaitForSingleObject(IntPtr handle, uint timeout);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool TerminateProcess(IntPtr process, uint code);

    public static void ExitLauncher(int code) {
        // 启动器不拥有 Job，也没有待刷新输出。避免退出时被宿主 CLR 的标准流关闭流程阻塞。
        if (!TerminateProcess(GetCurrentProcess(), unchecked((uint)code))) throw new Win32Exception();
    }

    public static void Hold(string name) {
        using (JobHandle job = CreateJobObject(IntPtr.Zero, name)) {
            int createError = Marshal.GetLastWin32Error();
            if (job.IsInvalid || createError == 183) throw new Win32Exception(createError);
            Limits limits = new Limits();
            limits.Basic.Flags = 0x2000;
            if (!SetInformationJobObject(job, 9, ref limits, (uint)Marshal.SizeOf(typeof(Limits)))) throw new Win32Exception();
            Console.Out.WriteLine("ready");
            Console.Out.Flush();
            Console.In.ReadToEnd();
            if (!TerminateJobObject(job, 1)) throw new Win32Exception();
            Stopwatch check = Stopwatch.StartNew();
            do {
                Accounting accounting;
                if (!QueryInformationJobObject(job, 1, out accounting, (uint)Marshal.SizeOf(typeof(Accounting)), IntPtr.Zero)) throw new Win32Exception();
                if (accounting.ActiveProcesses == 0) return;
                System.Threading.Thread.Sleep(10);
            } while (check.ElapsedMilliseconds < 4000);
            throw new TimeoutException("Worker job contains active processes after termination");
        }
    }

    static IntPtr InheritableStandardHandle(int id) {
        IntPtr source = GetStdHandle(id);
        IntPtr process = GetCurrentProcess();
        IntPtr duplicate;
        if (!DuplicateHandle(process, source, process, out duplicate, 0, true, 2)) throw new Win32Exception();
        return duplicate;
    }

    public static int Launch(string name, string executable, string args) {
        if (String.IsNullOrEmpty(executable) || executable.Contains("\"")) throw new ArgumentException("Invalid worker executable");
        var command = new StringBuilder("\"" + executable + "\" " + args);
        ProcessInfo child = new ProcessInfo();
        using (JobHandle job = OpenJobObject(1, false, name)) {
            if (job.IsInvalid) throw new Win32Exception();
            IntPtr size = IntPtr.Zero;
            InitializeProcThreadAttributeList(IntPtr.Zero, 2, 0, ref size);
            if (size == IntPtr.Zero) throw new Win32Exception();
            IntPtr attributes = IntPtr.Zero, handles = IntPtr.Zero, jobs = IntPtr.Zero;
            IntPtr input = IntPtr.Zero, output = IntPtr.Zero, error = IntPtr.Zero;
            bool initialized = false;
            try {
                attributes = Marshal.AllocHGlobal(size);
                if (!InitializeProcThreadAttributeList(attributes, 2, 0, ref size)) throw new Win32Exception();
                initialized = true;
                input = InheritableStandardHandle(-10);
                output = InheritableStandardHandle(-11);
                error = InheritableStandardHandle(-12);
                handles = Marshal.AllocHGlobal(3 * IntPtr.Size);
                Marshal.WriteIntPtr(handles, 0, input);
                Marshal.WriteIntPtr(handles, IntPtr.Size, output);
                Marshal.WriteIntPtr(handles, 2 * IntPtr.Size, error);
                jobs = Marshal.AllocHGlobal(IntPtr.Size);
                Marshal.WriteIntPtr(jobs, job.DangerousGetHandle());
                if (!UpdateProcThreadAttribute(attributes, 0, new IntPtr(0x00020002), handles, new IntPtr(3 * IntPtr.Size), IntPtr.Zero, IntPtr.Zero)) throw new Win32Exception();
                // 由系统在执行入口前加入 Job，不让启动器加入 Job 或启动未受管理的进程。
                if (!UpdateProcThreadAttribute(attributes, 0, new IntPtr(0x0002000D), jobs, new IntPtr(IntPtr.Size), IntPtr.Zero, IntPtr.Zero)) throw new Win32Exception();
                StartupInfoEx startup = new StartupInfoEx();
                startup.Info.Size = Marshal.SizeOf(typeof(StartupInfoEx));
                startup.Info.Flags = 0x100;
                startup.Info.Input = input;
                startup.Info.Output = output;
                startup.Info.Error = error;
                startup.Attributes = attributes;
                if (!CreateProcessW(null, command, IntPtr.Zero, IntPtr.Zero, true, 0x08080000, IntPtr.Zero, null, ref startup, out child)) {
                    int code = Marshal.GetLastWin32Error();
                    throw new Win32Exception(code, "Could not start process inside worker job: " + new Win32Exception(code).Message);
                }
            } finally {
                if (initialized) DeleteProcThreadAttributeList(attributes);
                if (attributes != IntPtr.Zero) Marshal.FreeHGlobal(attributes);
                if (handles != IntPtr.Zero) Marshal.FreeHGlobal(handles);
                if (jobs != IntPtr.Zero) Marshal.FreeHGlobal(jobs);
                if (input != IntPtr.Zero) CloseHandle(input);
                if (output != IntPtr.Zero) CloseHandle(output);
                if (error != IntPtr.Zero) CloseHandle(error);
            }
        }
        CloseHandle(child.Thread);
        try {
            // 只等目标进程的内核句柄，不复制管道也不等待后代关闭管道。
            if (WaitForSingleObject(child.Process, 0xffffffff) != 0) throw new Win32Exception();
            uint code;
            if (!GetExitCodeProcess(child.Process, out code)) throw new Win32Exception();
            return unchecked((int)code);
        } finally { CloseHandle(child.Process); }
    }
}
'@
  if ($Mode -eq 'hold') {
    [AgyWorkerJob]::Hold($jobName)
    exit 0
  }
  $options = ConvertFrom-Json -InputObject $launchJson
  [AgyWorkerJob]::ExitLauncher([AgyWorkerJob]::Launch($jobName, [string]$options.executable, [string]$options.arguments))
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  if ('AgyWorkerJob' -as [type]) { [AgyWorkerJob]::ExitLauncher(125) }
  exit 125
}
