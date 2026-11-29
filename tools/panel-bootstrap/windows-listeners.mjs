// Dependency-free Windows IP Helper query: avoid cold NetTCPIP/CIM module discovery on startup.
const nativeQuery = String.raw`Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Net;
using System.Runtime.InteropServices;
public static class PanelTcpOwners {
  [DllImport("iphlpapi.dll", SetLastError=true)]
  private static extern uint GetExtendedTcpTable(IntPtr table, ref uint size, bool order, int family, int tableClass, uint reserved);
  public static int[] Find(int port) {
    var owners = new List<int>();
    foreach (int family in new int[] { 2, 23 }) {
      uint size = 0;
      uint error = GetExtendedTcpTable(IntPtr.Zero, ref size, false, family, 3, 0);
      if (error != 0 && error != 122) throw new Win32Exception((int)error);
      bool complete = false;
      for (int attempt = 0; attempt < 3; attempt++) {
        if (size < 4) throw new InvalidOperationException("Invalid TCP table size");
        uint capacity = size;
        IntPtr buffer = Marshal.AllocHGlobal(checked((int)capacity));
        try {
          error = GetExtendedTcpTable(buffer, ref size, false, family, 3, 0);
          if (error == 122) continue;
          if (error != 0) throw new Win32Exception((int)error);
          int count = Marshal.ReadInt32(buffer), stride = family == 2 ? 24 : 56;
          if (size > capacity || count < 0 || count > ((long)capacity - 4) / stride) throw new InvalidOperationException("Invalid TCP table contents");
          for (int i = 0; i < count; i++) {
            IntPtr row = IntPtr.Add(buffer, checked(4 + i * stride));
            int portOffset = family == 2 ? 8 : 20;
            int localPort = (Marshal.ReadByte(row, portOffset) << 8) | Marshal.ReadByte(row, portOffset + 1);
            if (localPort != port || Marshal.ReadInt32(row, family == 2 ? 0 : 48) != 2) continue;
            if (family == 23 && Marshal.ReadInt32(row, 16) != 0) continue;
            var bytes = new byte[family == 2 ? 4 : 16];
            Marshal.Copy(IntPtr.Add(row, family == 2 ? 4 : 0), bytes, 0, bytes.Length);
            var address = new IPAddress(bytes);
            bool allowed = family == 2 ? address.Equals(IPAddress.Any) || address.Equals(IPAddress.Loopback)
              : address.Equals(IPAddress.IPv6Any) || address.Equals(IPAddress.Parse("::ffff:127.0.0.1"));
            int pid = Marshal.ReadInt32(row, family == 2 ? 20 : 52);
            if (allowed && pid > 0 && !owners.Contains(pid)) owners.Add(pid);
          }
          complete = true;
          break;
        } finally { Marshal.FreeHGlobal(buffer); }
      }
      if (!complete) throw new InvalidOperationException("TCP listener table kept changing");
    }
    return owners.ToArray();
  }
}
'@;
`;

export function windowsListenerQuery(port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid panel port');
  return nativeQuery + `$ids=@([PanelTcpOwners]::Find(${port})); `;
}
