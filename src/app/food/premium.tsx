import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import type { PurchasesPackage } from 'react-native-purchases';

import { Button, Card, Heading, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { getCurrentAccountState } from '@/lib/account';
import { configureSubscriptions, getSubscriptionOffering, isSubscriptionsConfigured, purchaseMonthlyPackage, restoreSubscription } from '@/lib/subscriptions';

export default function PremiumScreen() {
  const [title, setTitle] = useState('Photo estimates');
  const [price, setPrice] = useState('');
  const [pkg, setPkg] = useState<PurchasesPackage | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { void (async () => {
    try {
      const account = await getCurrentAccountState();
      if (account.status !== 'signed_in') { setMessage('Sign in to manage a photo estimate subscription.'); return; }
      if (!isSubscriptionsConfigured()) { setMessage('Subscription products are not configured on this build yet. Manual food logging remains free and offline.'); return; }
      await configureSubscriptions(account.userId);
      const offering = await getSubscriptionOffering();
      const selected = offering?.availablePackages[0];
      if (selected) { setPkg(selected); setTitle(selected.product.title); setPrice(selected.product.priceString); }
      else setMessage('No subscription product is available yet. Complete the RevenueCat and store product setup first.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not load subscription options.'); }
  })(); }, []);

  async function purchase() { if (!pkg) return; try { setBusy(true); setMessage(''); await purchaseMonthlyPackage(pkg); setMessage('Purchase received. Your monthly photo estimate allowance will appear after the server webhook is processed.'); } catch (e) { setMessage(e instanceof Error ? e.message : 'Purchase was not completed.'); } finally { setBusy(false); } }
  async function restore() { try { setBusy(true); setMessage(''); const info = await restoreSubscription(); setMessage(info.entitlements.active ? 'Purchase restored.' : 'No active purchase was found for this store account.'); } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not restore purchases.'); } finally { setBusy(false); } }
  return <Screen><Heading eyebrow="KINTREK PLUS" title={title} subtitle="Use a monthly allowance for editable meal photo estimates. Manual grams entry stays free." />
    <Card><Text style={styles.body}>Photo estimates are estimates, not medical or dietary advice. You review every food and gram amount before saving. The source photo is sent for processing and is not retained by Kinetrek.</Text>{price ? <Text style={styles.price}>{price} monthly</Text> : null}{message ? <Text style={styles.message}>{message}</Text> : null}{pkg ? <Button title={busy ? 'Working…' : `Subscribe ${price}`} disabled={busy} onPress={() => void purchase()} /> : null}<Button title="Restore purchases" secondary disabled={busy} onPress={() => void restore()} /><Button title="Back to food diary" secondary onPress={() => router.back()} /></Card>
  </Screen>;
}

const styles = StyleSheet.create({ body: { color: theme.muted, lineHeight: 20 }, price: { color: theme.accent, fontWeight: '900', fontSize: 20 }, message: { color: theme.text, lineHeight: 20 } });
