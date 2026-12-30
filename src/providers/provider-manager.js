/**
 * CINEMORA provider manager
 *
 * Keeps the production pipeline independent from any single video vendor.
 * Providers are registered by the Worker and implement:
 *   generate(body, env) -> Promise<Response>
 *   capabilities -> descriptive metadata
 *
 * The manager deliberately does not call a provider until a generation
 * request is made. This keeps provider selection cheap and predictable.
 */

export function createProviderManager({
  videoProviders = {},
  defaultVideoProvider = "huggingface"
} = {}) {
  const providers = Object.fromEntries(
    Object.entries(videoProviders).map(([id, provider]) => [
      String(id).toLowerCase(),
      provider
    ])
  );

  function selectedVideoProvider(env = {}) {
    const requested = String(
      env.CINEMORA_VIDEO_PROVIDER ||
      env.VIDEO_PROVIDER ||
      defaultVideoProvider
    ).trim().toLowerCase();

    return {
      id: requested,
      provider: providers[requested] || null
    };
  }

  return {
    getStatus(env = {}) {
      const selected = selectedVideoProvider(env);

      return {
        success: true,
        video: {
          selected: selected.id,
          default: defaultVideoProvider,
          available: Object.entries(providers).map(([id, provider]) => ({
            id,
            name: provider.name || id,
            capabilities: provider.capabilities || {}
          })),
          ready: Boolean(selected.provider && typeof selected.provider.generate === "function")
        }
      };
    },

    async generateVideo(body, env = {}) {
      const selected = selectedVideoProvider(env);

      if (!selected.provider) {
        throw new Error(
          `Video provider "${selected.id}" is not registered. Check the CINEMORA_VIDEO_PROVIDER setting.`
        );
      }

      if (typeof selected.provider.generate !== "function") {
        throw new Error(
          `Video provider "${selected.id}" is missing its generate() implementation.`
        );
      }

      return selected.provider.generate(body, env);
    }
  };
}
