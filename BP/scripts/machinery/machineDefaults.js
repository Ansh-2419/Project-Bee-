// Fallback machine settings, used when a block's JSON params are missing.
// Block JSON values (components → "projectbee:<machine>") take priority.
export function withDefaults(params, defaults) {
    return {
        ...defaults,
        ...params,
        entity:  { ...defaults.entity,  ...params?.entity  },
        machine: { ...defaults.machine, ...params?.machine },
    };
}
