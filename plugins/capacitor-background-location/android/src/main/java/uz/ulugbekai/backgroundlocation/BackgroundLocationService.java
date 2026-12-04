package uz.ulugbekai.backgroundlocation;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import org.json.JSONObject;
import org.json.JSONException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class BackgroundLocationService extends Service implements LocationListener {
    public static final String ACTION_START = "uz.ulugbekai.location.START";
    public static final String ACTION_STOP = "uz.ulugbekai.location.STOP";
    private static final String CHANNEL = "ulugbek_live_location";
    private static volatile boolean running = false;
    private LocationManager locationManager;
    private String endpointUrl = "", bearerToken = "";
    private JSONObject bodyFields = new JSONObject();
    private final ExecutorService sender = Executors.newSingleThreadExecutor();
    private long lastSentAt = 0L;

    public static boolean isRunning() { return running; }

    @Override public void onCreate() {
        super.onCreate();
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        createChannel();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) { stopTracking(); return START_NOT_STICKY; }
        if (ACTION_START.equals(intent.getAction())) {
            endpointUrl = intent.getStringExtra("endpointUrl");
            bearerToken = intent.getStringExtra("bearerToken");
            try { bodyFields = new JSONObject(intent.getStringExtra("bodyFields") == null ? "{}" : intent.getStringExtra("bodyFields")); }
            catch (JSONException ignored) { bodyFields = new JSONObject(); }
            startForeground(901, notification("Haydovchi joylashuvi xavfsiz uzatilmoqda"));
            startTracking();
        }
        return START_STICKY;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "ULUGBEK jonli GPS", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Faol taksi yoki yuk buyurtmasida haydovchi GPS kuzatuvi");
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }

    private Notification notification(String text) {
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle("ULUGBEK AI — GPS faol")
            .setContentText(text)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
    }

    private void startTracking() {
        if (ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED &&
            ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            stopTracking(); return;
        }
        try {
            locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 5000L, 0f, this, Looper.getMainLooper());
            running = true;
        } catch (SecurityException | IllegalArgumentException error) {
            Log.e("ULUGBEK_GPS", "Location subscription failed", error);
            stopTracking();
        }
    }

    @Override public void onLocationChanged(Location location) {
        long now = System.currentTimeMillis();
        if (now - lastSentAt < 4500L) return;
        lastSentAt = now;
        sender.execute(() -> sendLocation(location));
    }

    private void sendLocation(Location location) {
        HttpURLConnection connection = null;
        try {
            JSONObject body = new JSONObject(bodyFields.toString());
            body.put("lat", location.getLatitude());
            body.put("lng", location.getLongitude());
            body.put("accuracy", location.hasAccuracy() ? location.getAccuracy() : 100);
            body.put("heading", location.hasBearing() ? location.getBearing() : JSONObject.NULL);
            body.put("speed", location.hasSpeed() ? location.getSpeed() : JSONObject.NULL);
            connection = (HttpURLConnection) new URL(endpointUrl).openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Authorization", "Bearer " + bearerToken);
            byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
            connection.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream output = connection.getOutputStream()) { output.write(bytes); }
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) Log.w("ULUGBEK_GPS", "Location API returned HTTP " + status);
            else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationManager manager = getSystemService(NotificationManager.class);
                manager.notify(901, notification("GPS yangilandi · " + Math.round(location.getAccuracy()) + " m aniqlik"));
            }
        } catch (Exception error) { Log.e("ULUGBEK_GPS", "Location upload failed", error); }
        finally { if (connection != null) connection.disconnect(); }
    }

    private void stopTracking() {
        try { if (locationManager != null) locationManager.removeUpdates(this); } catch (SecurityException ignored) {}
        running = false;
        stopForeground(true);
        stopSelf();
    }

    @Override public void onDestroy() {
        stopTracking();
        sender.shutdownNow();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
