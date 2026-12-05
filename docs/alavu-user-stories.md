# Alavu: User Stories

Status: draft. Stories tagged "hypothesis" have not yet been validated with users. Thresholds written as [X] are set from test results.

## How to read these

- **Story:** one user, one action, one outcome: "As a [user], I want [action], so that [outcome]".
- **Acceptance criteria:** pass/fail checks anyone can run on the live app.
- **Evidence:** observed (seen happening) or hypothesis (believed, not yet validated).

## User

A solo tailor or small boutique owner in Tamil Nadu, on a budget Android phone, in a noisy shop.

## A1. Record measurements by voice, with spoken corrections

**Evidence:** hypothesis, from one tailor conversation: mistakes happen while both hands are on the tape.

**Story:** As a tailor, I want to say measurements aloud while measuring, so that I never stop to write and never lose a number.

**Acceptance criteria**

- Given the Measure screen is open, when I say "chest 34 arai", then chest shows 34.5.
- Given I said "waist 28", when I then say "illa 29", then waist shows 29 and no second waist value is created.
- Given I say "sleeve 10 mukkal", then sleeve shows 10.75.
- Given a number is unclear, then Alavu asks me to confirm (for example "34 or 44?") and does not guess.
- On the voice test set, at least [X]% of fields are filled correctly, in quiet and with background noise (both reported).

## A2. Start an order from Home by voice

**Evidence:** hypothesis: typing a name and phone number mid-fitting breaks the flow.

**Story:** As a tailor, I want to say "Priya, new blouse" on the Home screen, so that the order opens without typing.

**Acceptance criteria**

- Given the Home screen and a granted microphone, when I say "Priya, new blouse", then a new blouse order opens for Priya.
- Given two customers named Priya, then Alavu asks which one before opening an order.
- Given the phrase is misheard, then I can correct it by voice or by tapping in under [X] seconds.
- Works on Android Chrome and iPhone Safari (known gap: Safari microphone behaviour, tracked as a bug).

## A3. Give the customer a written record

**Evidence:** hypothesis: disputes over delivery date and advance, and re-measuring, come from having nothing in writing.

**Story:** As a customer, I want a message with my measurements, delivery date and balance, so that I can check them later and avoid arguments.

**Acceptance criteria**

- Given a saved order, then the customer's WhatsApp message includes measurements, delivery date, advance paid and balance due.
- Given the tailor says the order is ready, then the customer gets a message with the balance to pay.
- Alavu reads back only name, garment, date and advance aloud, never measurements.
- Given no phone number was captured, then saving still works and the tailor is told no message was sent.
