import 'react-native-get-random-values';

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as aesjs from 'aes-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const storagePrefix = 'kinetrek.auth.session';

class LargeSecureStore {
  async getItem(key: string): Promise<string | null> {
    const stored = await AsyncStorage.getItem(key);
    if (!stored) return null;
    const separator = stored.indexOf(':');
    if (separator < 1) throw new Error('The saved account session is damaged. Sign in again.');
    const keyId = stored.slice(0, separator);
    const ciphertext = stored.slice(separator + 1);
    const encryptionKeyHex = await SecureStore.getItemAsync(`${storagePrefix}.${keyId}`);
    if (!encryptionKeyHex) throw new Error('The saved account session key is missing. Sign in again.');
    const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(encryptionKeyHex), new aesjs.Counter(1));
    const decrypted = cipher.decrypt(aesjs.utils.hex.toBytes(ciphertext));
    return textDecoder.decode(decrypted);
  }

  async setItem(key: string, value: string): Promise<void> {
    const previous = await AsyncStorage.getItem(key);
    const previousSeparator = previous?.indexOf(':') ?? -1;
    const previousKeyId = previousSeparator > 0 ? previous?.slice(0, previousSeparator) : null;
    const randomKey = crypto.getRandomValues(new Uint8Array(32));
    const keyId = aesjs.utils.hex.fromBytes(crypto.getRandomValues(new Uint8Array(12)));
    const cipher = new aesjs.ModeOfOperation.ctr(randomKey, new aesjs.Counter(1));
    const encrypted = cipher.encrypt(textEncoder.encode(value));
    const keyName = `${storagePrefix}.${keyId}`;

    await SecureStore.setItemAsync(keyName, aesjs.utils.hex.fromBytes(randomKey));
    try {
      await AsyncStorage.setItem(key, `${keyId}:${aesjs.utils.hex.fromBytes(encrypted)}`);
    } catch (error) {
      await SecureStore.deleteItemAsync(keyName);
      throw error;
    }
    if (previousKeyId && previousKeyId !== keyId) await SecureStore.deleteItemAsync(`${storagePrefix}.${previousKeyId}`);
  }

  async removeItem(key: string): Promise<void> {
    const stored = await AsyncStorage.getItem(key);
    await AsyncStorage.removeItem(key);
    const separator = stored?.indexOf(':') ?? -1;
    if (separator > 0) await SecureStore.deleteItemAsync(`${storagePrefix}.${stored?.slice(0, separator)}`);
  }
}

const browserStorage = {
  getItem: async (key: string) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(key)),
  setItem: async (key: string, value: string) => { if (typeof localStorage !== 'undefined') localStorage.setItem(key, value); },
  removeItem: async (key: string) => { if (typeof localStorage !== 'undefined') localStorage.removeItem(key); },
};

export const authStorage = Platform.OS === 'web' ? browserStorage : new LargeSecureStore();
