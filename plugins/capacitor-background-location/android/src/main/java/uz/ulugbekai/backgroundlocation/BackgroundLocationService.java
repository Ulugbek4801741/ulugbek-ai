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
import android.speech.tts.TextToSpeech;
import java.util.Locale;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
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
    private String endpointUrl = "", bearerToken = "", cameraApiUrl = "";
    private JSONObject bodyFields = new JSONObject();
    private JSONArray navigationSteps = new JSONArray();
    private int nextNavigationStep = 0;
    private final ExecutorService sender = Executors.newSingleThreadExecutor();
    private long lastSentAt = 0L, lastCameraFetchAt = 0L, lastSpeedWarningAt = 0L;
    private TextToSpeech speech;
    private final Set<String> alertedCameras = new HashSet<>();

    public static boolean isRunning() { return running; }

    @Override public void onCreate() {
        super.onCreate();
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        speech = new TextToSpeech(this, status -> { if (status == TextToSpeech.SUCCESS && speech != null) speech.setLanguage(new Locale("uz", "UZ")); });
        createChannel();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) { stopTracking(true); return START_NOT_STICKY; }
        android.content.SharedPreferences saved = getSharedPreferences("ulugbek_background_gps", MODE_PRIVATE);
        if (intent != null && ACTION_START.equals(intent.getAction())) {
            endpointUrl = intent.getStringExtra("endpointUrl");
            bearerToken = intent.getStringExtra("bearerToken");
            cameraApiUrl = intent.getStringExtra("cameraApiUrl");
            try { navigationSteps = new JSONArray(intent.getStringExtra("navigationSteps") == null ? "[]" : intent.getStringExtra("navigationSteps")); nextNavigationStep = 0; }
            catch (JSONException ignored) { navigationSteps = new JSONArray(); nextNavigationStep = 0; }
            try { bodyFields = new JSONObject(intent.getStringExtra("bodyFields") == null ? "{}" : intent.getStringExtra("bodyFields")); }
            catch (JSONException ignored) { bodyFields = new JSONObject(); }
            saved.edit().putString("endpointUrl",endpointUrl).putString("bearerToken",bearerToken).putString("cameraApiUrl",cameraApiUrl).putString("bodyFields",bodyFields.toString()).putString("navigationSteps",navigationSteps.toString()).apply();
        } else if (intent == null) {
            endpointUrl=saved.getString("endpointUrl","");bearerToken=saved.getString("bearerToken","");cameraApiUrl=saved.getString("cameraApiUrl","");
            try { bodyFields=new JSONObject(saved.getString("bodyFields","{}"));navigationSteps=new JSONArray(saved.getString("navigationSteps","[]")); }
            catch(JSONException ignored){bodyFields=new JSONObject();navigationSteps=new JSONArray();}
        }
        if (endpointUrl == null || endpointUrl.isEmpty() || bearerToken == null || bearerToken.isEmpty()) { stopTracking(false); return START_NOT_STICKY; }
        startForeground(901, notification("Haydovchi joylashuvi xavfsiz uzatilmoqda"));
        startTracking();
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
            stopTracking(true); return;
        }
        try {
            locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 5000L, 0f, this, Looper.getMainLooper());
            running = true;
        } catch (SecurityException | IllegalArgumentException error) {
            Log.e("ULUGBEK_GPS", "Location subscription failed", error);
            stopTracking(true);
        }
    }

    @Override public void onLocationChanged(Location location) {
        long now = System.currentTimeMillis();
        if (now - lastSentAt < 4500L) return;
        lastSentAt = now;
        sender.execute(() -> sendLocation(location));
        if (navigationSteps != null && nextNavigationStep < navigationSteps.length()) sender.execute(() -> checkNavigation(location));
        if (cameraApiUrl != null && !cameraApiUrl.isEmpty() && now - lastCameraFetchAt > 30000L) { lastCameraFetchAt = now; sender.execute(() -> checkNearbyCameras(location)); }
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
            if (status == 401 || status == 403 || status == 404 || status == 409) { Log.w("ULUGBEK_GPS", "Active trip is no longer authorized; stopping GPS"); stopTracking(true); }
            else if (status < 200 || status >= 300) Log.w("ULUGBEK_GPS", "Location API returned HTTP " + status);
            else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationManager manager = getSystemService(NotificationManager.class);
                manager.notify(901, notification("GPS yangilandi · " + Math.round(location.getAccuracy()) + " m aniqlik"));
            }
        } catch (Exception error) { Log.e("ULUGBEK_GPS", "Location upload failed", error); }
        finally { if (connection != null) connection.disconnect(); }
    }

    private static double distanceMeters(double lat1, double lon1, double lat2, double lon2) {
        double r = 6371000.0, p1 = Math.toRadians(lat1), p2 = Math.toRadians(lat2);
        double dp = Math.toRadians(lat2-lat1), dl = Math.toRadians(lon2-lon1);
        double a = Math.sin(dp/2)*Math.sin(dp/2) + Math.cos(p1)*Math.cos(p2)*Math.sin(dl/2)*Math.sin(dl/2);
        return 2*r*Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    }

    private void checkNavigation(Location current) {
        if (speech == null || nextNavigationStep >= navigationSteps.length()) return;
        try {
            JSONObject step = navigationSteps.optJSONObject(nextNavigationStep);
            if (step == null) { nextNavigationStep++; return; }
            double lat = step.optDouble("lat", Double.NaN), lng = step.optDouble("lng", Double.NaN);
            if (Double.isNaN(lat) || Double.isNaN(lng)) { nextNavigationStep++; return; }
            if (distanceMeters(current.getLatitude(), current.getLongitude(), lat, lng) <= 250) {
                String instruction = step.optString("text", "Yo‘nalish bo‘yicha harakatlaning");
                speech.speak("250 metrda " + instruction, TextToSpeech.QUEUE_FLUSH, null, "turn-" + nextNavigationStep);
                nextNavigationStep++;
            }
        } catch (Exception error) { Log.w("ULUGBEK_GPS", "Turn instruction failed", error); }
    }

    private void checkNearbyCameras(Location current) {
        HttpURLConnection connection = null;
        try {
            String url = cameraApiUrl + "?lat=" + current.getLatitude() + "&lng=" + current.getLongitude() + "&radius=5000";
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setRequestMethod("GET"); connection.setConnectTimeout(8000); connection.setReadTimeout(8000);
            connection.setRequestProperty("Accept", "application/json");
            if (connection.getResponseCode() != 200) return;
            StringBuilder text = new StringBuilder();
            try (java.io.BufferedReader reader = new java.io.BufferedReader(new java.io.InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                String line; while ((line = reader.readLine()) != null) text.append(line);
            }
            JSONObject result = new JSONObject(text.toString());
            JSONArray cameras = result.optJSONArray("cameras");
            if (cameras == null) return;
            for (int i=0; i<cameras.length(); i++) {
                JSONObject camera = cameras.optJSONObject(i); if (camera == null) continue;
                String id = camera.optString("id", "");
                double lat = camera.optDouble("lat", Double.NaN), lng = camera.optDouble("lng", Double.NaN);
                if (id.isEmpty() || Double.isNaN(lat) || Double.isNaN(lng)) continue;
                double meters = distanceMeters(current.getLatitude(), current.getLongitude(), lat, lng);
                if (meters > 1000) alertedCameras.remove(id);
                if (meters <= 500 && !alertedCameras.contains(id)) {
                    alertedCameras.add(id);
                    String limit = camera.optString("maxspeed", "");
                    String message = "Oldinda xaritada belgilangan tezlik nazorati nuqtasi bor. Tezlik chekloviga rioya qiling.";
                    try {
                        int limitValue = Integer.parseInt(limit.replaceAll("[^0-9]", ""));
                        if (current.hasSpeed() && current.getSpeed()*3.6 > limitValue + 3 && System.currentTimeMillis()-lastSpeedWarningAt > 15000L) {
                            lastSpeedWarningAt = System.currentTimeMillis();
                            message = "Diqqat. Tezlik cheklovidan oshdingiz. Sekinlashing.";
                        }
                    } catch (Exception ignored) {}
                    if (speech != null) speech.speak(message, TextToSpeech.QUEUE_FLUSH, null, "camera-" + id);
                    break;
                }
            }
        } catch (Exception error) { Log.w("ULUGBEK_GPS", "Camera feed unavailable", error); }
        finally { if (connection != null) connection.disconnect(); }
    }

    private void stopTracking(boolean clearSavedConfig) {
        try { if (locationManager != null) locationManager.removeUpdates(this); } catch (SecurityException ignored) {}
        running = false;
        if (clearSavedConfig) getSharedPreferences("ulugbek_background_gps", MODE_PRIVATE).edit().clear().apply();
        stopForeground(true);
        stopSelf();
    }

    @Override public void onDestroy() {
        try { if (locationManager != null) locationManager.removeUpdates(this); } catch (SecurityException ignored) {}
        running = false;
        stopForeground(true);
        sender.shutdownNow();
        if (speech != null) { speech.stop(); speech.shutdown(); speech = null; }
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
