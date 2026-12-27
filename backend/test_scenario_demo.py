
from services.calculations import simulate_financial_scenario
import json

# Current financial situation
baseline_income = 85000
baseline_expenses = 43218

# What-if scenario: salary increases by ₹10,000
changes = [
    {
        "type": "income_increase",
        "amount": 10000
    }
]

# Run the simulation
result = simulate_financial_scenario(
    baseline_income,
    baseline_expenses,
    changes
)

# Display results
print(json.dumps(result, indent=4))
