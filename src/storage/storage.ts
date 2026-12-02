import { RESET_PRESERVED_SETTINGS } from './storageConstants';


export const getStorage = <T>(key: string, defaultValue?: T): Promise<T> => {
    return new Promise((resolve) => {
        chrome.storage.local.get([key], (result) => {
            resolve(result[key] ?? defaultValue);
        });
    });
}

export const setStorage = (key: string, value: any) => {
    return new Promise((resolve) => {
        chrome.storage.local.set(
            {
                [key]: value,
            },
            () => {
                resolve(value);
            }
        );
    });
}

export const setStorageMany = (items: Record<string, any>): Promise<void> => {
    return new Promise((resolve) => {
        chrome.storage.local.set(items, () => {
            resolve();
        });
    });
}

export const removeFromStorage = async (key_prefix : string, keep : readonly string[] = []) => {
    const items = await chrome.storage.local.get(null);
    const keys = Object.keys(items).filter(key => key.startsWith(key_prefix) && !keep.includes(key));
    if (keys.length > 0) await chrome.storage.local.remove(keys);
}

/** "Reset settings": clears settings.* but keeps MIDI/joystick mappings and user data (API keys, theme, ...). */
export const resetSettings = () => removeFromStorage('settings.', RESET_PRESERVED_SETTINGS);