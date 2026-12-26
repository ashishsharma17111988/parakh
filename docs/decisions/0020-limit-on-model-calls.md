# 0020: A limit on model calls for one job review

Status: accepted

## Context

Every use of the agent loop stopped after 8 model calls. The number was fixed, the popup did not say why a review had stopped, and jobs that need two or three calls had the same room as a full review. Model calls cost the person money, so the owner asked for a limit people can set themselves, on the calls inside one review and not on the number of reviews.

## Decision

- Settings, AI model has "Most AI calls for one job review", from 4 to 20, starting at 10. It is kept with the other settings and sent with each review as `maxCalls`. The server checks the range and stops the loop there.
- When a review reaches the limit, the popup names it and links to the setting. A score that was already worked out is still shown.
- The smaller jobs have fixed limits: 6 calls for drafting details, 6 for answers on a form, 4 for finding skills. A resume line and the connection test are one call each.
- There is no limit on how many jobs a person reviews.

## Consequences

- A typical review takes about six calls, so a low limit can stop it before it finishes, and those calls are still paid for. The setting says how many a review usually needs.
- The limit counts turns of the loop. A request the service refuses, for being too fast or for a setting the model does not know, may be sent again within the same turn.
- The numbers live on both sides. A unit test keeps them equal.
