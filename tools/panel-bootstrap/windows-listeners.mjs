// Dependency-free Windows IP Helper query, without cold C#/NetTCPIP/CIM compilation or discovery.
// Use .NET constructors directly so the cold path does not autoload PowerShell cmdlet modules.
// Emit only the fixed P/Invoke signature in memory; no compiler process, generated file or private runtime.
const nativeQuery = String.raw`
$assembly = [AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('PanelTcpOwners'), [Reflection.Emit.AssemblyBuilderAccess]::Run);
$module = $assembly.DefineDynamicModule('Native');
$builder = $module.DefineType('PanelTcpOwners', [Reflection.TypeAttributes]::Public);
$signature = [Type[]]@([IntPtr], [UInt32].MakeByRefType(), [Int32], [Int32], [Int32], [UInt32]);
$method = $builder.DefinePInvokeMethod('GetExtendedTcpTable', 'iphlpapi.dll', [Reflection.MethodAttributes]'Public,Static,PinvokeImpl', [Reflection.CallingConventions]::Standard, [UInt32], $signature, [Runtime.InteropServices.CallingConvention]::Winapi, [Runtime.InteropServices.CharSet]::Auto);
$method.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig);
$native = $builder.CreateType().GetMethod('GetExtendedTcpTable');
$owners = [Collections.Generic.HashSet[int]]::new();
foreach ($family in @(2, 23)) {
  $arguments = [Object[]]@([IntPtr]::Zero, [UInt32]0, [Int32]0, [Int32]$family, [Int32]3, [UInt32]0);
  $resultCode = $native.Invoke($null, $arguments);
  if ($resultCode -ne 0 -and $resultCode -ne 122) { throw 'Cannot query TCP owner table' };
  $size = [UInt32]$arguments[1]; $complete = $false;
  for ($attempt = 0; $attempt -lt 3; $attempt++) {
    if ($size -lt 4 -or $size -gt [Int32]::MaxValue) { throw 'Invalid TCP table size' };
    $capacity = $size; $buffer = [Runtime.InteropServices.Marshal]::AllocHGlobal([Int32]$capacity);
    try {
      $arguments[0] = $buffer; $arguments[1] = [UInt32]$capacity;
      $resultCode = $native.Invoke($null, $arguments); $size = [UInt32]$arguments[1];
      if ($resultCode -eq 122) { continue };
      if ($resultCode -ne 0) { throw 'Cannot read TCP owner table' };
      $count = [Runtime.InteropServices.Marshal]::ReadInt32($buffer);
      $stride = if ($family -eq 2) { 24 } else { 56 };
      if ($size -gt $capacity -or $count -lt 0 -or $count -gt ([Int64]$capacity - 4) / $stride) { throw 'Invalid TCP table contents' };
      for ($i = 0; $i -lt $count; $i++) {
        $row = [IntPtr]::Add($buffer, 4 + $i * $stride);
        $portOffset = if ($family -eq 2) { 8 } else { 20 };
        $localPort = ([Int32][Runtime.InteropServices.Marshal]::ReadByte($row, $portOffset) -shl 8) -bor [Int32][Runtime.InteropServices.Marshal]::ReadByte($row, $portOffset + 1);
        $stateOffset = if ($family -eq 2) { 0 } else { 48 };
        if ($localPort -ne $panelPort -or [Runtime.InteropServices.Marshal]::ReadInt32($row, $stateOffset) -ne 2) { continue };
        if ($family -eq 23 -and [Runtime.InteropServices.Marshal]::ReadInt32($row, 16) -ne 0) { continue };
        $bytes = [byte[]]::new($(if ($family -eq 2) { 4 } else { 16 }));
        $addressOffset = if ($family -eq 2) { 4 } else { 0 };
        [Runtime.InteropServices.Marshal]::Copy([IntPtr]::Add($row, $addressOffset), $bytes, 0, $bytes.Length);
        $address = [Net.IPAddress]::new($bytes);
        $allowed = if ($family -eq 2) { $address.Equals([Net.IPAddress]::Any) -or $address.Equals([Net.IPAddress]::Loopback) }
          else { $address.Equals([Net.IPAddress]::IPv6Any) -or $address.Equals([Net.IPAddress]::Parse('::ffff:127.0.0.1')) };
        $pidOffset = if ($family -eq 2) { 20 } else { 52 };
        $ownerPid = [Runtime.InteropServices.Marshal]::ReadInt32($row, $pidOffset);
        if ($allowed -and $ownerPid -gt 0) { [void]$owners.Add($ownerPid) };
      };
      $complete = $true; break;
    } finally { [Runtime.InteropServices.Marshal]::FreeHGlobal($buffer) };
  };
  if (!$complete) { throw 'TCP listener table kept changing' };
};
$ids = @($owners);
`;

export function windowsListenerQuery(port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid panel port');
  return `$panelPort = ${port}; ` + nativeQuery;
}
