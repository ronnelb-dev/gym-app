import Purchases, { type CustomerInfo, type PurchasesOffering } from 'react-native-purchases';
import { Platform } from 'react-native';

const apiKey = (Platform.OS === 'ios'
  ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY
  : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY)?.trim() ?? process.env.EXPO_PUBLIC_REVENUECAT_API_KEY?.trim() ?? '';
let configured = false;

export function isSubscriptionsConfigured() { return Boolean(apiKey); }

export async function configureSubscriptions(userId: string) {
  if (!apiKey) return false;
  if (!configured) {
    Purchases.configure({ apiKey });
    configured = true;
  }
  await Purchases.logIn(userId);
  return true;
}

export async function getSubscriptionOffering(): Promise<PurchasesOffering | null> {
  if (!configured) return null;
  const offerings = await Purchases.getOfferings();
  return offerings.current ?? null;
}

export async function purchaseMonthlyPackage(pkg: Parameters<typeof Purchases.purchasePackage>[0]): Promise<CustomerInfo> {
  if (!configured) throw new Error('Subscriptions are not configured for this build.');
  return (await Purchases.purchasePackage(pkg)).customerInfo;
}

export async function restoreSubscription(): Promise<CustomerInfo> {
  if (!configured) throw new Error('Subscriptions are not configured for this build.');
  return Purchases.restorePurchases();
}
