# Icons

Written by `npm run build:icons -w @chart/catalogue -- <folder>`. Do not edit by hand: change the tables in `scripts/` and run it again.

`<folder>` holds the unpacked downloads as `aws`, `gcp-core`, `gcp-cat` and `gcp-legacy`.

| Icons   | Source                                                                                                            | Version                                         |
| ------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `aws`   | [AWS Architecture Icons](https://aws.amazon.com/architecture/icons/)                                              | Release of 31 July 2026                         |
| `gcp`   | [Google Cloud icons](https://cloud.google.com/icons): core products, product categories, and the legacy pack      | Early 2025 for the first two, 2021 for the last |
| `brand` | [Simple Icons](https://simpleicons.org), drawn here on a tile in the colour of the brand                          | npm package 16.41.0                             |

All were downloaded on 24 December 2026.

## Terms

The MIT licence of this repository does not cover these files. Names and logos are trademarks of their owners, who have nothing to do with Chart. If one is yours and you want it gone, open an issue.

- **AWS**: © Amazon Web Services. AWS allows customers and partners to use the icons to create architecture diagrams. It also publishes the set in [aws-icons-for-plantuml](https://github.com/awslabs/aws-icons-for-plantuml) under [CC BY-ND 2.0](https://creativecommons.org/licenses/by-nd/2.0/), which allows sharing them with credit and without changing them.
- **Google Cloud**: © Google. Offered for diagrams and technical documentation. The page names no licence for the files themselves.
- **Brands**: the shapes come from Simple Icons, which is released under CC0. It lists a licence of their own for these logos, each put on a coloured tile here:

| Logo                   | Licence      |
| ---------------------- | ------------ |
| Android, Git           | CC BY 3.0    |
| Debian, Jenkins        | CC BY-SA 3.0 |
| OpenTelemetry          | CC BY 4.0    |
| Rust                   | CC BY-SA 4.0 |
| Apache Kafka           | Apache 2.0   |
| JavaScript             | MIT          |

Vue is left out because its logo may not be used commercially.

## What is changed

AWS and Google Cloud icons look as they did in their packs. The files are made smaller, and the ids inside them are renamed so that several can share a page. A Google Cloud product with a current icon uses it, one without has its legacy icon, and one that is in neither pack uses the icon of its category.
