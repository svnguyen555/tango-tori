<!-- Identifies third-party dictionary and example-sentence data used by Tango Tori. -->

# Third-party notices

## JMdict and JMdict_e_examp

Tango Tori can use locally configured copies of JMdict and `JMdict_e_examp`
data files supplied by the Electronic Dictionary Research and Development Group
(EDRDG). JMdict dictionary data is made available under the Creative Commons
Attribution-ShareAlike 4.0 International License.

Tango Tori does not include these XML files in its source repository, packages,
or generated Anki decks. Users configure their own local copies through backend
environment variables.

- EDRDG dictionary license: https://www.edrdg.org/edrdg/licence.html
- EDRDG JMdict downloads: https://www.edrdg.org/pub/Nihongo/

## Tatoeba example sentences

When configured with `JMdict_e_examp`, Tango Tori retrieves Japanese-English
example sentence pairs linked to dictionary entries. The pair's learner-facing
provenance is shown as **Example source: Tatoeba**.

Tatoeba data can use different Creative Commons licenses depending on the
individual sentence. Tango Tori currently retains and displays the dataset-level
Tatoeba source label, but it does not preserve sentence IDs, contributor names,
or per-sentence license metadata from the example XML file.

Before bundling, republishing, hosting, or otherwise redistributing example
sentence data, review the applicable source data and sentence-level licensing
requirements.

- Tatoeba terms of use: https://tatoeba.org/en/terms_of_use
- Tatoeba: https://tatoeba.org/