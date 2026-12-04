import { safeStorage } from 'electron'
import type { Encryptor } from './secret-store'

/** safeStorage-backed encryptor used by the app (macOS Keychain). */
export const safeStorageEncryptor: Encryptor = {
  isAvailable: () => safeStorage.isEncryptionAvailable(),
  encryptString: (value) => safeStorage.encryptString(value),
  decryptString: (value) => safeStorage.decryptString(value)
}
