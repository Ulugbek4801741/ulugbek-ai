import type { PluginListenerHandle } from "@capacitor/core";
export interface BackgroundLocationPlugin {
  start(options: { endpointUrl: string; bearerToken: string; bodyFields?: Record<string, string | number | boolean> }): Promise<{ running: boolean }>;
  stop(): Promise<{ running: boolean }>;
  status(): Promise<{ running: boolean }>;
}
export declare const BackgroundLocation: BackgroundLocationPlugin;
