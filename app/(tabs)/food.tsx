import { EmptyState, Heading, Screen } from '@/components/AppUI';

export default function FoodScreen() {
  return <Screen>
    <Heading eyebrow="NUTRITION" title="Food log" subtitle="Nutrition is the next vertical slice of the offline-first build." />
    <EmptyState title="Food logging is queued next" body="The product spec covers manual portions, custom foods, TDEE targets, nutrient totals, and optional paid AI photo estimates. Logs will work offline; AI estimates need internet and a subscription quota." />
  </Screen>;
}
