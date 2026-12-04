# AI provider benchmark

Before enabling production photo estimates, collect 30 consented meal photos with weighed ingredients and a reference nutrient calculation. Run the same images through the configured OpenAI and Gemini adapters, keeping provider/model, latency, token/image dimensions, cost, and normalized item output. Compare absolute calorie error per meal first; if the mean error is within five percentage points, choose the lower cost provider. Review large portion errors and food-not-found cases manually. Do not commit photos, API keys, or personal meal data to this repository.

Required launch inputs:

- A consented, weighed 30-photo evaluation set held outside the app repository.
- Provider API keys and regional retention/training terms reviewed by the owner.
- RevenueCat iOS and Android public SDK keys, one monthly product, entitlement identifier, and webhook secret.
- Store sandbox purchases and restores on a physical iPhone/iPad and Android device.

The Edge Function fails closed when `AI_MEAL_PROVIDER` or its provider key is missing. Suggested environment values are `AI_MEAL_PROVIDER=openai|gemini`, `OPENAI_API_KEY`/`OPENAI_MODEL`, `GEMINI_API_KEY`/`GEMINI_MODEL`, and `AI_MONTHLY_ALLOWANCE`.
