package uz.ulugbekai.backgroundlocation;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name = "BackgroundLocation", permissions = {
    @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }),
    @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class BackgroundLocationPlugin extends Plugin {
    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("location") != com.getcapacitor.PermissionState.GRANTED) {
            requestPermissionForAlias("location", call, "locationPermissionResult");
            return;
        }
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != com.getcapacitor.PermissionState.GRANTED) requestPermissionForAlias("notifications", call, "notificationPermissionResult");
        else startService(call);
    }

    @PermissionCallback
    private void notificationPermissionResult(PluginCall call) { startService(call); }

    @PermissionCallback
    private void locationPermissionResult(PluginCall call) {
        if (getPermissionState("location") == com.getcapacitor.PermissionState.GRANTED) {
            if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != com.getcapacitor.PermissionState.GRANTED) requestPermissionForAlias("notifications", call, "notificationPermissionResult");
            else startService(call);
        } else call.reject("Fon GPS uchun joylashuv ruxsati berilmadi.");
    }

    private void startService(PluginCall call) {
        String endpoint = call.getString("endpointUrl");
        String token = call.getString("bearerToken");
        if (endpoint == null) endpoint = "";
        if (token == null) token = "";
        String cameraApiUrl = call.getString("cameraApiUrl");
        if (cameraApiUrl == null) cameraApiUrl = "";
        JSObject fields = call.getObject("bodyFields");
        if (fields == null) fields = new JSObject();
        if (!endpoint.startsWith("https://") || token.length() < 32) {
            call.reject("GPS server manzili yoki kirish tokeni noto‘g‘ri.");
            return;
        }
        Intent intent = new Intent(getContext(), BackgroundLocationService.class);
        intent.setAction(BackgroundLocationService.ACTION_START);
        intent.putExtra("endpointUrl", endpoint);
        intent.putExtra("bearerToken", token);
        intent.putExtra("bodyFields", fields.toString());
        intent.putExtra("cameraApiUrl", cameraApiUrl);
        Object steps = call.getData().opt("navigationSteps");
        intent.putExtra("navigationSteps", steps == null ? "[]" : steps.toString());
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) getContext().startForegroundService(intent);
            else getContext().startService(intent);
            JSObject result = new JSObject(); result.put("running", true); call.resolve(result);
        } catch (Exception error) { call.reject("Fon GPS xizmatini ishga tushirib bo‘lmadi.", error); }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Intent intent = new Intent(getContext(), BackgroundLocationService.class);
        intent.setAction(BackgroundLocationService.ACTION_STOP);
        getContext().startService(intent);
        JSObject result = new JSObject(); result.put("running", false); call.resolve(result);
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject result = new JSObject(); result.put("running", BackgroundLocationService.isRunning()); call.resolve(result);
    }
}
