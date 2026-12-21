package com.vadhiv.pos;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import androidx.core.content.ContextCompat;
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
import java.io.OutputStream;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "BluetoothPrinter",
    permissions = {
        @Permission(
            alias = "bluetoothConnect",
            strings = { Manifest.permission.BLUETOOTH_CONNECT }
        )
    }
)
public class BluetoothPrinterPlugin extends Plugin {

    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final int WRITE_CHUNK_SIZE = 512;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private BluetoothSocket activeSocket = null;
    private OutputStream outputStream = null;
    private String connectedName = null;
    private String connectedAddress = null;

    private BluetoothAdapter getBluetoothAdapter() {
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        if (manager != null) {
            return manager.getAdapter();
        }
        return BluetoothAdapter.getDefaultAdapter();
    }

    private boolean hasBluetoothConnectPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return true;
        }
        return ContextCompat.checkSelfPermission(
            getContext(),
            Manifest.permission.BLUETOOTH_CONNECT
        ) == PackageManager.PERMISSION_GRANTED;
    }

    private void ensurePermissionAndRun(PluginCall call, Runnable action) {
        if (hasBluetoothConnectPermission()) {
            action.run();
            return;
        }
        requestPermissionForAlias("bluetoothConnect", call, "handleBluetoothPermission");
    }

    @PermissionCallback
    private void handleBluetoothPermission(PluginCall call) {
        if (getPermissionState("bluetoothConnect") != PermissionState.GRANTED) {
            call.reject("Bluetooth permission is required to connect to the printer.");
            return;
        }

        String method = call.getMethodName();
        if ("getPairedDevices".equals(method)) {
            listPairedDevicesInternal(call);
        } else if ("connect".equals(method)) {
            connectInternal(call);
        } else if ("write".equals(method)) {
            writeInternal(call);
        } else {
            call.resolve();
        }
    }

    @PluginMethod
    public void getPairedDevices(PluginCall call) {
        ensurePermissionAndRun(call, () -> listPairedDevicesInternal(call));
    }

    @SuppressLint("MissingPermission")
    private void listPairedDevicesInternal(PluginCall call) {
        BluetoothAdapter adapter = getBluetoothAdapter();
        if (adapter == null) {
            call.reject("Bluetooth is not supported on this device.");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("Bluetooth is turned off. Please enable Bluetooth and try again.");
            return;
        }

        try {
            Set<BluetoothDevice> bonded = adapter.getBondedDevices();
            JSArray devices = new JSArray();
            if (bonded != null) {
                for (BluetoothDevice device : bonded) {
                    JSObject item = new JSObject();
                    String name = device.getName();
                    item.put("name", (name != null && !name.isEmpty()) ? name : "Bluetooth Device");
                    item.put("address", device.getAddress());
                    devices.put(item);
                }
            }
            JSObject result = new JSObject();
            result.put("devices", devices);
            call.resolve(result);
        } catch (SecurityException ex) {
            call.reject("Bluetooth permission denied: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void connect(PluginCall call) {
        ensurePermissionAndRun(call, () -> connectInternal(call));
    }

    private void connectInternal(PluginCall call) {
        String address = call.getString("address");
        if (address == null || address.trim().isEmpty()) {
            call.reject("Printer Bluetooth address is required.");
            return;
        }
        String trimmedAddress = address.trim();

        executor.execute(() -> {
            try {
                JSObject info = openConnection(trimmedAddress);
                call.resolve(info);
            } catch (Exception ex) {
                call.reject(ex.getMessage() != null ? ex.getMessage() : "Failed to connect to Bluetooth printer.");
            }
        });
    }

    @SuppressLint("MissingPermission")
    private synchronized JSObject openConnection(String address) throws IOException {
        BluetoothAdapter adapter = getBluetoothAdapter();
        if (adapter == null) {
            throw new IOException("Bluetooth is not supported on this device.");
        }
        if (!adapter.isEnabled()) {
            throw new IOException("Bluetooth is turned off. Please enable Bluetooth first.");
        }

        if (activeSocket != null && activeSocket.isConnected() && address.equalsIgnoreCase(connectedAddress)) {
            JSObject existing = new JSObject();
            existing.put("name", connectedName != null ? connectedName : "Bluetooth Printer");
            existing.put("address", connectedAddress);
            existing.put("connected", true);
            return existing;
        }

        closeSocketInternal();

        BluetoothDevice device = adapter.getRemoteDevice(address);
        try {
            if (adapter.isDiscovering()) {
                adapter.cancelDiscovery();
            }
        } catch (SecurityException ignored) {
            // Non-fatal: BLUETOOTH_SCAN may not be granted on some devices
        }

        BluetoothSocket socket = null;
        try {
            socket = device.createRfcommSocketToServiceRecord(SPP_UUID);
            socket.connect();
        } catch (IOException primaryEx) {
            safeClose(socket);
            // Fallback for thermal printers that require an insecure RFCOMM socket
            try {
                socket = device.createInsecureRfcommSocketToServiceRecord(SPP_UUID);
                socket.connect();
            } catch (IOException fallbackEx) {
                safeClose(socket);
                throw new IOException("Could not connect to printer. Make sure it is powered on and paired.");
            }
        }

        activeSocket = socket;
        outputStream = socket.getOutputStream();
        String name = device.getName();
        connectedName = (name != null && !name.isEmpty()) ? name : "Bluetooth Printer";
        connectedAddress = device.getAddress();

        JSObject result = new JSObject();
        result.put("name", connectedName);
        result.put("address", connectedAddress);
        result.put("connected", true);
        return result;
    }

    @PluginMethod
    public void write(PluginCall call) {
        ensurePermissionAndRun(call, () -> writeInternal(call));
    }

    private void writeInternal(PluginCall call) {
        String base64Data = call.getString("data");
        String address = call.getString("address");

        if (base64Data == null || base64Data.isEmpty()) {
            call.reject("No print data provided.");
            return;
        }

        byte[] bytes;
        try {
            bytes = Base64.decode(base64Data, Base64.DEFAULT);
        } catch (IllegalArgumentException ex) {
            call.reject("Invalid base64 print data.");
            return;
        }

        executor.execute(() -> {
            try {
                writeBytesInternal(bytes, address);
                call.resolve();
            } catch (Exception ex) {
                call.reject(ex.getMessage() != null ? ex.getMessage() : "Failed to send data to Bluetooth printer.");
            }
        });
    }

    private synchronized void writeBytesInternal(byte[] bytes, String fallbackAddress) throws IOException {
        if (activeSocket == null || !activeSocket.isConnected() || outputStream == null) {
            String target = (fallbackAddress != null && !fallbackAddress.trim().isEmpty())
                ? fallbackAddress.trim()
                : connectedAddress;
            if (target == null || target.isEmpty()) {
                throw new IOException("No Bluetooth printer connected. Please select a printer in Printer Setup.");
            }
            openConnection(target);
        }

        try {
            sendChunks(bytes);
        } catch (IOException ex) {
            String target = connectedAddress != null ? connectedAddress : fallbackAddress;
            closeSocketInternal();
            if (target == null || target.isEmpty()) {
                throw new IOException("Printer connection was lost. Please reconnect.");
            }
            openConnection(target);
            sendChunks(bytes);
        }
    }

    private void sendChunks(byte[] bytes) throws IOException {
        for (int offset = 0; offset < bytes.length; offset += WRITE_CHUNK_SIZE) {
            int length = Math.min(WRITE_CHUNK_SIZE, bytes.length - offset);
            outputStream.write(bytes, offset, length);
            outputStream.flush();
            if (offset + length < bytes.length) {
                try {
                    Thread.sleep(20);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
            }
        }
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        executor.execute(() -> {
            synchronized (this) {
                closeSocketInternal();
            }
            JSObject result = new JSObject();
            result.put("connected", false);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void isConnected(PluginCall call) {
        boolean connected = activeSocket != null && activeSocket.isConnected() && outputStream != null;
        JSObject result = new JSObject();
        result.put("connected", connected);
        if (connected) {
            result.put("name", connectedName != null ? connectedName : "Bluetooth Printer");
            result.put("address", connectedAddress != null ? connectedAddress : "");
        }
        call.resolve(result);
    }

    @PluginMethod
    public void openBluetoothSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception ex) {
            call.reject("Could not open Bluetooth settings.");
        }
    }

    private void closeSocketInternal() {
        if (outputStream != null) {
            try {
                outputStream.close();
            } catch (IOException ignored) {}
            outputStream = null;
        }
        safeClose(activeSocket);
        activeSocket = null;
    }

    private void safeClose(BluetoothSocket socket) {
        if (socket != null) {
            try {
                socket.close();
            } catch (IOException ignored) {}
        }
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (this) {
            closeSocketInternal();
        }
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
