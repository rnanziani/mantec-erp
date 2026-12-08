package cl.mantec.plugins.bluetoothspp;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.IOException;
import java.io.InputStream;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
  name = "BluetoothSpp",
  permissions = {
    @Permission(strings = { Manifest.permission.BLUETOOTH_CONNECT }, alias = "btConnect"),
    @Permission(strings = { Manifest.permission.BLUETOOTH_SCAN }, alias = "btScan")
  }
)
public class BluetoothSppPlugin extends Plugin {
  private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

  private BluetoothSocket socket;
  private final ExecutorService io = Executors.newSingleThreadExecutor();
  private final AtomicBoolean reading = new AtomicBoolean(false);

  @PluginMethod
  public void isAvailable(PluginCall call) {
    BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
    JSObject ret = new JSObject();
    ret.put("available", adapter != null && adapter.isEnabled());
    call.resolve(ret);
  }

  @PluginMethod
  public void requestPermissions(PluginCall call) {
    if (
      getPermissionState("btConnect") != PermissionState.GRANTED ||
      getPermissionState("btScan") != PermissionState.GRANTED
    ) {
      requestPermissionForAliases(new String[] { "btConnect", "btScan" }, call, "permissionsCallback");
    } else {
      JSObject ret = new JSObject();
      ret.put("btConnect", "granted");
      ret.put("btScan", "granted");
      call.resolve(ret);
    }
  }

  @PermissionCallback
  private void permissionsCallback(PluginCall call) {
    JSObject ret = new JSObject();
    ret.put("btConnect", getPermissionState("btConnect").toString());
    ret.put("btScan", getPermissionState("btScan").toString());
    if (getPermissionState("btConnect") == PermissionState.GRANTED) {
      call.resolve(ret);
    } else {
      call.reject("Permiso Bluetooth denegado");
    }
  }

  @SuppressLint("MissingPermission")
  @PluginMethod
  public void listBonded(PluginCall call) {
    JSArray devices = new JSArray();
    JSObject ret = new JSObject();
    try {
      if (getPermissionState("btConnect") != PermissionState.GRANTED) {
        // Sin permiso: lista vacía (no tumbar la WebView con SecurityException)
        ret.put("devices", devices);
        call.resolve(ret);
        return;
      }
      BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
      if (adapter != null) {
        Set<BluetoothDevice> bonded = adapter.getBondedDevices();
        if (bonded != null) {
          for (BluetoothDevice d : bonded) {
            JSObject item = new JSObject();
            String name = d.getName() != null ? d.getName() : d.getAddress();
            item.put("id", d.getAddress());
            item.put("name", name);
            item.put("address", d.getAddress());
            devices.put(item);
          }
        }
      }
      ret.put("devices", devices);
      call.resolve(ret);
    } catch (SecurityException e) {
      ret.put("devices", new JSArray());
      call.resolve(ret);
    } catch (Exception e) {
      call.reject("No se pudo listar Bluetooth: " + e.getMessage(), e);
    }
  }

  @SuppressLint("MissingPermission")
  @PluginMethod
  public void connect(PluginCall call) {
    String address = call.getString("address");
    if (address == null || address.isEmpty()) {
      call.reject("address requerido");
      return;
    }

    io.execute(() -> {
      try {
        disconnectInternal();
        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null) {
          call.reject("Bluetooth no disponible");
          return;
        }
        BluetoothDevice device = adapter.getRemoteDevice(address);
        BluetoothSocket s = device.createRfcommSocketToServiceRecord(SPP_UUID);
        adapter.cancelDiscovery();
        s.connect();
        socket = s;
        startReader(s);
        getActivity().runOnUiThread(call::resolve);
      } catch (Exception e) {
        getActivity().runOnUiThread(() -> call.reject("No se pudo conectar: " + e.getMessage(), e));
      }
    });
  }

  @PluginMethod
  public void disconnect(PluginCall call) {
    io.execute(() -> {
      disconnectInternal();
      getActivity().runOnUiThread(call::resolve);
    });
  }

  private void disconnectInternal() {
    reading.set(false);
    if (socket != null) {
      try {
        socket.close();
      } catch (IOException ignored) {
      }
      socket = null;
    }
  }

  private void startReader(BluetoothSocket s) {
    reading.set(true);
    io.execute(() -> {
      byte[] buf = new byte[256];
      try {
        InputStream in = s.getInputStream();
        while (reading.get()) {
          int n = in.read(buf);
          if (n < 0) break;
          if (n == 0) continue;
          byte[] chunk = new byte[n];
          System.arraycopy(buf, 0, chunk, 0, n);
          String b64 = Base64.encodeToString(chunk, Base64.NO_WRAP);
          String ascii = new String(chunk, "US-ASCII");
          JSObject ev = new JSObject();
          ev.put("base64", b64);
          ev.put("data", ascii);
          notifyListeners("data", ev);
        }
      } catch (Exception e) {
        if (reading.get()) {
          notifyListeners("connectionLost", new JSObject());
        }
      } finally {
        reading.set(false);
      }
    });
  }

  @Override
  protected void handleOnDestroy() {
    disconnectInternal();
    io.shutdownNow();
    super.handleOnDestroy();
  }
}
