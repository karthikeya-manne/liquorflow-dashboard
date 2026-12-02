# LiquorFlow database

Shop data is stored in **Cloud Firestore**. Firebase Authentication identifies the user. The Express API checks that the signed-in user owns the shop before reading or writing.

MongoDB has been removed from this project. Do not add `MONGODB_URI` back.

Firestore layout:

- `shops/{shopId}`
- `shops/{shopId}/products/{productId}`
- `shops/{shopId}/sales/{saleId}`
- `shops/{shopId}/invoiceHistory/{invoiceId}`
- `shops/{shopId}/orders/{orderId}`
- `shops/{shopId}/stockMovements/{movementId}`
- `shops/{shopId}/dailySummaries/{yyyy-mm-dd}`
- `adminUsers/{uid}` for super admins

Security rules: `backend/firestore.rules`. Indexes: `backend/firestore.indexes.json`.
