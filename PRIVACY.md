# Privacy

Honor Stand does not create buyer accounts, run analytics, or load third-party scripts on buyer pages other than the redirect to Stripe Checkout.

A buyer who chooses "Save my card" gets a random HttpOnly cookie. Only its hash is stored, mapped to a Stripe Customer on that stand's connected account.

A stand's products, invoices, logo and sign photo are stored in Honor Stand's database and deleted with the stand.

## Feedback

Signed-in farmers can tap the feedback button in the owner app (`/manage`) to send an idea, a problem, or praise. Submissions are stored in Honor Stand's own database. No third-party form, widget, or analytics service is used.

Ryan reads every note. He sees:

- the message
- whether it is an idea, a problem, or praise
- the farmer's free / pro / not sure preference, when shown
- the stand's name
- which owner page the note was sent from
- contact details only if the farmer checked "It's OK for Ryan to contact me about this"

He does not see the owner key, sales, or buyers. No IP address, user agent, device id, or cookie value is stored with a submission.

If a stand is deleted, its feedback is kept for planning, without the stand's name, stand id, or contact details.

To ask for a note to be removed, send another message from the feedback button. Ryan can delete a submission from the review list.

The public privacy page is `/privacy`.
