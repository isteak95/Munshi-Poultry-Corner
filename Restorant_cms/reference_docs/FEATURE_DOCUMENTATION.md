# Billing Book - Comprehensive Feature Documentation

This document provides a complete, structured catalog of all modules and features extracted from the **Billing Book Help Documentation** and verified against the 94 downloaded reference UI screenshots in `downloaded_images/`.

Following the reference documentation approach:
> **For every feature, the short explanation/hint is provided first, followed by its navigation path, available user actions, and the corresponding reference UI screenshot.**

---

## 📑 Table of Contents

1. [Dashboard (1 screenshots)](#dashboard)
2. [Categories (2 screenshots)](#categories)
3. [Brands (2 screenshots)](#brands)
4. [Variants (2 screenshots)](#variants)
5. [Items (4 screenshots)](#items)
6. [Services (3 screenshots)](#services)
7. [Print Labels (1 screenshots)](#print-labels)
8. [Suppliers (5 screenshots)](#suppliers)
9. [Customers (5 screenshots)](#customers)
10. [Purchase (6 screenshots)](#purchase)
11. [Purchase Return (6 screenshots)](#purchase-return)
12. [Quotation (2 screenshots)](#quotation)
13. [Sales (9 screenshots)](#sales)
14. [Sales Return (6 screenshots)](#sales-return)
15. [Expenses (4 screenshots)](#expenses)
16. [Places (4 screenshots)](#places)
17. [Users (4 screenshots)](#users)
18. [SMS (4 screenshots)](#sms)
19. [Warehouse (2 screenshots)](#warehouse)
20. [Stock Transfer (2 screenshots)](#stock-transfer)
21. [Stock Adjustment (2 screenshots)](#stock-adjustment)
22. [Settings (15 screenshots)](#settings)
23. [Full Group By Check (3 screenshots)](#full-group-by-check)

---

## <a id="dashboard"></a>Dashboard

### 1. Dashboard Overview & Business Desk

* **Module:** Dashboard
* **Feature Name:** Dashboard Overview & Business Desk
* **Short Description / Hint:** All-in-one executive desk displaying attractive summary metrics, admin subscription chart, store information table, quick shortcut links, total suppliers, customers, purchase invoices, sales invoices, sales vs purchase bar chart, and sales items % pie chart.
* **Navigation Path:** `Left Sidebar -> Dashboard`
* **Available Actions:** View summary statistics, Click shortcut links, Inspect charts, Filter store information
* **Related Screenshot:** `dashboard-1.png` *(Original: `screen-shots/dashboard_2.png`)*

![Dashboard Overview & Business Desk](downloaded_images/dashboard-1.png)

---

## <a id="categories"></a>Categories

### 1. New Category

* **Module:** Categories
* **Feature Name:** New Category
* **Short Description / Hint:** Adding a Category is an easy task. Enter Category name, description (optional field), and click on the Save button.
* **Navigation Path:** `Category -> New Category`
* **Available Actions:** Save, Close
* **Related Screenshot:** `categories-1.png` *(Original: `screen-shots/category-add.png`)*

![New Category](downloaded_images/categories-1.png)

---

### 2. Categories List

* **Module:** Categories
* **Feature Name:** Categories List
* **Short Description / Hint:** View all added categories in a table with management capabilities to edit or delete existing categories.
* **Navigation Path:** `Categorys -> Categorys List`
* **Available Actions:** Edit, Delete, Search, Export (Copy, CSV, Excel, PDF, Print)
* **Related Screenshot:** `categories-2.png` *(Original: `screen-shots/categorys-list.png`)*

![Categories List](downloaded_images/categories-2.png)

---

## <a id="brands"></a>Brands

### 1. New Brand

* **Module:** Brands
* **Feature Name:** New Brand
* **Short Description / Hint:** Adding a Brand is an easy task. Enter Brand name, description (optional field), and click on the Save button.
* **Navigation Path:** `Brand -> New Brand`
* **Available Actions:** Save, Close
* **Related Screenshot:** `brands-1.png` *(Original: `screen-shots/brand-add.png`)*

![New Brand](downloaded_images/brands-1.png)

---

### 2. Brands List

* **Module:** Brands
* **Feature Name:** Brands List
* **Short Description / Hint:** View all added brands and manage the list using Delete and Edit actions.
* **Navigation Path:** `Brands -> Brands List`
* **Available Actions:** Edit, Delete, Search, Export
* **Related Screenshot:** `brands-2.png` *(Original: `screen-shots/brands-list.png`)*

![Brands List](downloaded_images/brands-2.png)

---

## <a id="variants"></a>Variants

### 1. New Variant

* **Module:** Variants
* **Feature Name:** New Variant
* **Short Description / Hint:** Adding a Variant is an easy task. Enter Variant name, description (optional field), and click on the Save button.
* **Navigation Path:** `Variant -> New Variant`
* **Available Actions:** Save, Close
* **Related Screenshot:** `variants-1.png` *(Original: `screen-shots/variant.png`)*

![New Variant](downloaded_images/variants-1.png)

---

### 2. Variant List

* **Module:** Variants
* **Feature Name:** Variant List
* **Short Description / Hint:** View all added item variants and manage them via Delete and Edit actions.
* **Navigation Path:** `Variant -> Variant List`
* **Available Actions:** Edit, Delete, Search, Export
* **Related Screenshot:** `variants-2.png` *(Original: `screen-shots/variant_list.png`)*

![Variant List](downloaded_images/variants-2.png)

---

## <a id="items"></a>Items

### 1. New Item (General & Basic Details)

* **Module:** Items
* **Feature Name:** New Item (General & Basic Details)
* **Short Description / Hint:** Adding an Item is an easy task. Enter Item name, Category, Unit, SKU (optional), Alert Quantity (optional), Item Image (optional), and Barcode/Item code.
* **Navigation Path:** `Items -> New Item`
* **Available Actions:** Save, Close
* **Related Screenshot:** `items-1.png` *(Original: `screen-shots/item-add.png`)*

![New Item (General & Basic Details)](downloaded_images/items-1.png)

---

### 2. New Item (Pricing, Tax & Opening Stock)

* **Module:** Items
* **Feature Name:** New Item (Pricing, Tax & Opening Stock)
* **Short Description / Hint:** Enter Purchase Price (Without Tax), Tax Type (Inclusive / Exclusive), Tax selection, Profit Margin (%), Sales Price, Opening Stock, Lot number (optional), and Expiry Date (optional).
* **Navigation Path:** `Items -> New Item`
* **Available Actions:** Save, Close
* **Related Screenshot:** `items-2.png` *(Original: `screen-shots/item-add-2.png`)*

![New Item (Pricing, Tax & Opening Stock)](downloaded_images/items-2.png)

---

### 3. Items List

* **Module:** Items
* **Feature Name:** Items List
* **Short Description / Hint:** View all added items and manage item records via Delete and Edit actions, print barcodes, or view stock levels.
* **Navigation Path:** `Items -> Items List`
* **Available Actions:** Edit, Delete, Action dropdown, Print Barcode, Search, Export
* **Related Screenshot:** `items-3.png` *(Original: `screen-shots/items-list.png`)*

![Items List](downloaded_images/items-3.png)

---

### 4. Import Items

* **Module:** Items
* **Feature Name:** Import Items
* **Short Description / Hint:** Bulk import items using CSV/Excel file format. Recommended batch size is 400 to 500 items at a time for optimal server performance.
* **Navigation Path:** `Items -> Import Items`
* **Available Actions:** Download Sample File, Choose CSV File, Import / Upload, Close
* **Related Screenshot:** `items-4.png` *(Original: `screen-shots/import_items.png`)*

![Import Items](downloaded_images/items-4.png)

---

## <a id="services"></a>Services

### 1. New Service

* **Module:** Services
* **Feature Name:** New Service
* **Short Description / Hint:** Adding a Service is an easy task. Enter Service or Item name, select Category, select Image (optional), Price (Without Tax), Tax, Tax Type (Inclusive/Exclusive), and click Save.
* **Navigation Path:** `Services -> New Service`
* **Available Actions:** Save, Close
* **Related Screenshot:** `services-1.png` *(Original: `screen-shots/service.png`)*

![New Service](downloaded_images/services-1.png)

---

### 2. Services List

* **Module:** Services
* **Feature Name:** Services List
* **Short Description / Hint:** View all added services and manage entries using Delete and Edit actions.
* **Navigation Path:** `Items -> Items/Services List`
* **Available Actions:** Edit, Delete, Search, Export
* **Related Screenshot:** `services-2.png` *(Original: `screen-shots/service_list.png`)*

![Services List](downloaded_images/services-2.png)

---

### 3. Import Services

* **Module:** Services
* **Feature Name:** Import Services
* **Short Description / Hint:** Bulk import service items via CSV format. Recommended import volume is 400 to 500 items at a time.
* **Navigation Path:** `Items -> Import Services`
* **Available Actions:** Download Sample Format, Upload CSV, Import, Close
* **Related Screenshot:** `services-3.png` *(Original: `screen-shots/import_services.png`)*

![Import Services](downloaded_images/services-3.png)

---

## <a id="print-labels"></a>Print Labels

### 1. Barcode / Label Printing

* **Module:** Print Labels
* **Feature Name:** Barcode / Label Printing
* **Short Description / Hint:** Select items from the search box, specify the number of label quantities needed for each item, click Preview, and print barcode sheets.
* **Navigation Path:** `Items -> Print Labels`
* **Available Actions:** Search Item, Set Quantity, Preview, Print, Clear
* **Related Screenshot:** `print-labels-1.png` *(Original: `screen-shots/print_labels.png`)*

![Barcode / Label Printing](downloaded_images/print-labels-1.png)

---

## <a id="suppliers"></a>Suppliers

### 1. New Supplier

* **Module:** Suppliers
* **Feature Name:** New Supplier
* **Short Description / Hint:** Adding a Supplier is an easy task. Enter Supplier name, Mobile, Phone, Email, GST Number, Tax Number, Opening Balance, Country (optional), State, City, Postcode (optional), Address (optional), and click Save.
* **Navigation Path:** `Suppliers -> New Supplier`
* **Available Actions:** Save, Close
* **Related Screenshot:** `suppliers-1.png` *(Original: `screen-shots/supplier-add.png`)*

![New Supplier](downloaded_images/suppliers-1.png)

---

### 2. Suppliers List

* **Module:** Suppliers
* **Feature Name:** Suppliers List
* **Short Description / Hint:** View all registered suppliers and manage records using Delete and Edit actions. Quick access to Due Payments and Return Due Payments.
* **Navigation Path:** `Suppliers -> Suppliers List`
* **Available Actions:** Edit, Delete, Action dropdown (Due Payments, Return Due Payments, Pay Due, Pay Return Due), Search, Export
* **Related Screenshot:** `suppliers-2.png` *(Original: `screen-shots/suppliers-list.png`)*

![Suppliers List](downloaded_images/suppliers-2.png)

---

### 3. Supplier Due Payments

* **Module:** Suppliers
* **Feature Name:** Supplier Due Payments
* **Short Description / Hint:** Inspect supplier purchase due payments list and execute pending balance settlements.
* **Navigation Path:** `Suppliers -> Suppliers List -> Action Button -> Due Payments`
* **Available Actions:** Pay Due, View Payments, Print, Close
* **Related Screenshot:** `suppliers-3.png` *(Original: `screen-shots/supplier-due-payments.png`)*

![Supplier Due Payments](downloaded_images/suppliers-3.png)

---

### 4. Supplier Return Due Payments

* **Module:** Suppliers
* **Feature Name:** Supplier Return Due Payments
* **Short Description / Hint:** Inspect purchase return due payments and manage refund receivables from suppliers.
* **Navigation Path:** `Suppliers -> Suppliers List -> Action Button -> Return Due Payments`
* **Available Actions:** Receive / Pay Return Due, View Payments, Close
* **Related Screenshot:** `suppliers-4.png` *(Original: `screen-shots/supplier-return-due-payments.png`)*

![Supplier Return Due Payments](downloaded_images/suppliers-4.png)

---

### 5. Import Suppliers

* **Module:** Suppliers
* **Feature Name:** Import Suppliers
* **Short Description / Hint:** Bulk import suppliers from CSV/Excel spreadsheet.
* **Navigation Path:** `Suppliers -> Import Supplier`
* **Available Actions:** Download Sample File, Upload File, Import, Close
* **Related Screenshot:** `suppliers-5.png` *(Original: `screen-shots/import_suppliers.png`)*

![Import Suppliers](downloaded_images/suppliers-5.png)

---

## <a id="customers"></a>Customers

### 1. New Customer

* **Module:** Customers
* **Feature Name:** New Customer
* **Short Description / Hint:** Adding a Customer is an easy task. Enter Customer name, Mobile, Phone, Email, GST Number, Tax Number, Opening Balance, Country (optional), State, City, Postcode (optional), Address (optional), and click Save.
* **Navigation Path:** `Customers -> New Customer`
* **Available Actions:** Save, Close
* **Related Screenshot:** `customers-1.png` *(Original: `screen-shots/customer-add.png`)*

![New Customer](downloaded_images/customers-1.png)

---

### 2. Customers List

* **Module:** Customers
* **Feature Name:** Customers List
* **Short Description / Hint:** View all registered customers and manage customer profiles using Delete and Edit actions.
* **Navigation Path:** `Customers -> Customers List`
* **Available Actions:** Edit, Delete, Action dropdown (Due Payments, Return Due Payments, Receive Due, Pay Return Due), Search, Export
* **Related Screenshot:** `customers-2.png` *(Original: `screen-shots/customers-list.png`)*

![Customers List](downloaded_images/customers-2.png)

---

### 3. Customer Due Payments

* **Module:** Customers
* **Feature Name:** Customer Due Payments
* **Short Description / Hint:** Inspect customer receivables and outstanding credit invoices for collection.
* **Navigation Path:** `Customers -> Customers List -> Action Button -> Due Payments`
* **Available Actions:** Receive Payment, View Payments, Print, Close
* **Related Screenshot:** `customers-3.png` *(Original: `screen-shots/customer-due-payments.png`)*

![Customer Due Payments](downloaded_images/customers-3.png)

---

### 4. Customer Return Due Payments

* **Module:** Customers
* **Feature Name:** Customer Return Due Payments
* **Short Description / Hint:** Inspect customer sales return due payments and manage refund obligations to customers.
* **Navigation Path:** `Customers -> Customers List -> Action Button -> Return Due Payments`
* **Available Actions:** Pay Return Due, View Payments, Close
* **Related Screenshot:** `customers-4.png` *(Original: `screen-shots/customer-return-due-payments.png`)*

![Customer Return Due Payments](downloaded_images/customers-4.png)

---

### 5. Import Customers

* **Module:** Customers
* **Feature Name:** Import Customers
* **Short Description / Hint:** Bulk import customers from CSV/Excel spreadsheet.
* **Navigation Path:** `Customers -> Import Customers`
* **Available Actions:** Download Sample Format, Upload File, Import, Close
* **Related Screenshot:** `customers-5.png` *(Original: `screen-shots/import_customers.png`)*

![Import Customers](downloaded_images/customers-5.png)

---

## <a id="purchase"></a>Purchase

### 1. New Purchase Entry

* **Module:** Purchase
* **Feature Name:** New Purchase Entry
* **Short Description / Hint:** Entering purchase information into inventory. Select purchase date, supplier (with instant supplier creation), purchase status (Received/Pending/Ordered), reference number, search items (by name, barcode, or SKU), specify purchase quantity, price, tax, discount, other charges, and payment information in a single form.
* **Navigation Path:** `Purchase -> New Purchase`
* **Available Actions:** Save, Quick Add Supplier, Item Search, Remove Item Row, Clear
* **Related Screenshot:** `purchases-1.png` *(Original: `screen-shots/purchase-entry.png`)*

![New Purchase Entry](downloaded_images/purchases-1.png)

---

### 2. Purchases List

* **Module:** Purchase
* **Feature Name:** Purchases List
* **Short Description / Hint:** View all purchase transactions, check payment and delivery status, and manage purchases via Delete, Edit, and Action menus.
* **Navigation Path:** `Purchase -> Purchase List`
* **Available Actions:** Edit, Delete, View Invoice, Pay Now, View Payments, Print, Export
* **Related Screenshot:** `purchases-2.png` *(Original: `screen-shots/purchases-list.png`)*

![Purchases List](downloaded_images/purchases-2.png)

---

### 3. Purchase Invoice View

* **Module:** Purchase
* **Feature Name:** Purchase Invoice View
* **Short Description / Hint:** Detailed view of the generated purchase invoice with supplier info, line items, taxes, totals, and payment status.
* **Navigation Path:** `Purchase -> Purchase List -> Action -> View Invoice`
* **Available Actions:** Print, Generate PDF, Close
* **Related Screenshot:** `purchases-3.png` *(Original: `screen-shots/purchase-invoice.png`)*

![Purchase Invoice View](downloaded_images/purchases-3.png)

---

### 4. Purchase Invoice PDF

* **Module:** Purchase
* **Feature Name:** Purchase Invoice PDF
* **Short Description / Hint:** Clean printable PDF layout of the purchase order/invoice for physical records or vendor sharing.
* **Navigation Path:** `Purchase -> Purchase List -> Action -> PDF`
* **Available Actions:** Download PDF, Print
* **Related Screenshot:** `purchases-4.png` *(Original: `screen-shots/purchase_invoice_pdf.png`)*

![Purchase Invoice PDF](downloaded_images/purchases-4.png)

---

### 5. View Purchase Payments

* **Module:** Purchase
* **Feature Name:** View Purchase Payments
* **Short Description / Hint:** Displays complete payment transaction history for a specific purchase, including date, payment type, amount, note, and user.
* **Navigation Path:** `Purchase -> Purchase List -> Click on Action Button -> Click on View Payments`
* **Available Actions:** Delete Payment, Print Receipt, Close
* **Related Screenshot:** `purchases-5.png` *(Original: `screen-shots/purchase-payments.png`)*

![View Purchase Payments](downloaded_images/purchases-5.png)

---

### 6. Pay Purchase Payments

* **Module:** Purchase
* **Feature Name:** Pay Purchase Payments
* **Short Description / Hint:** Modal form to record payments for outstanding purchase bills.
* **Navigation Path:** `Purchase -> Purchase List -> Click on Action Button -> Click on Pay now`
* **Available Actions:** Enter Amount, Select Payment Type, Enter Payment Note, Save, Close
* **Related Screenshot:** `purchases-6.png` *(Original: `screen-shots/pay-purchase-payments.png`)*

![Pay Purchase Payments](downloaded_images/purchases-6.png)

---

## <a id="purchase-return"></a>Purchase Return

### 1. New Purchase Return Entry

* **Module:** Purchase Return
* **Feature Name:** New Purchase Return Entry
* **Short Description / Hint:** Entering purchase return information. Select return date, supplier, return status (Return/Cancel), reference number, search items, enter return quantity, tax, discount, notes, and payment refund in a single form.
* **Navigation Path:** `Purchase -> Purchase Return List -> New Purchase Return`
* **Available Actions:** Save, Search Items, Remove Row, Clear
* **Related Screenshot:** `purchases-return-1.png` *(Original: `screen-shots/purchase-return-entry.png`)*

![New Purchase Return Entry](downloaded_images/purchases-return-1.png)

---

### 2. Purchases Return List

* **Module:** Purchase Return
* **Feature Name:** Purchases Return List
* **Short Description / Hint:** View all purchase returns and manage return records via Delete and Edit actions.
* **Navigation Path:** `Purchase -> Purchase Return List`
* **Available Actions:** Edit, Delete, View Invoice, Pay Now, View Payments, Search, Export
* **Related Screenshot:** `purchases-return-2.png` *(Original: `screen-shots/purchase-return-list.png`)*

![Purchases Return List](downloaded_images/purchases-return-2.png)

---

### 3. Purchase Return Invoice View

* **Module:** Purchase Return
* **Feature Name:** Purchase Return Invoice View
* **Short Description / Hint:** Standard on-screen display of the purchase return voucher/invoice.
* **Navigation Path:** `Purchase -> Purchase Return List -> Action -> View Invoice`
* **Available Actions:** Print, Generate PDF, Close
* **Related Screenshot:** `purchases-return-3.png` *(Original: `screen-shots/purchase-return-invoice.png`)*

![Purchase Return Invoice View](downloaded_images/purchases-return-3.png)

---

### 4. Purchase Return Invoice PDF

* **Module:** Purchase Return
* **Feature Name:** Purchase Return Invoice PDF
* **Short Description / Hint:** Printable PDF layout of the purchase return invoice.
* **Navigation Path:** `Purchase -> Purchase Return List -> Action -> PDF`
* **Available Actions:** Download PDF, Print
* **Related Screenshot:** `purchases-return-4.png` *(Original: `screen-shots/purchase_return_invoice_pdf.png`)*

![Purchase Return Invoice PDF](downloaded_images/purchases-return-4.png)

---

### 5. View Purchase Return Payments

* **Module:** Purchase Return
* **Feature Name:** View Purchase Return Payments
* **Short Description / Hint:** History of refund amounts received or settled against the purchase return.
* **Navigation Path:** `Purchase -> Purchase Return List -> Click on Action Button -> Click on View Payments`
* **Available Actions:** Delete Payment, Print Receipt, Close
* **Related Screenshot:** `purchases-return-5.png` *(Original: `screen-shots/purchase-return-payments.png`)*

![View Purchase Return Payments](downloaded_images/purchases-return-5.png)

---

### 6. Pay Purchase Return Payments

* **Module:** Purchase Return
* **Feature Name:** Pay Purchase Return Payments
* **Short Description / Hint:** Modal dialog to record refund settlement from the supplier.
* **Navigation Path:** `Purchase -> Purchase Return List -> Click on Action Button -> Click on Pay now`
* **Available Actions:** Enter Amount, Select Payment Type, Enter Note, Save, Close
* **Related Screenshot:** `purchases-return-6.png` *(Original: `screen-shots/pay-purchase-return-payments.png`)*

![Pay Purchase Return Payments](downloaded_images/purchases-return-6.png)

---

## <a id="quotation"></a>Quotation

### 1. New Quotation

* **Module:** Quotation
* **Feature Name:** New Quotation
* **Short Description / Hint:** Create quotations/estimates for customers. Quotations can later be converted directly into sales invoices.
* **Navigation Path:** `Left Sidebar -> Quotation -> New Quotation`
* **Available Actions:** Save, Convert to Invoice, Search Items, Clear, Close
* **Related Screenshot:** `quotations-1.png` *(Original: `screen-shots/create_quotation.png`)*

![New Quotation](downloaded_images/quotations-1.png)

---

### 2. Quotation List

* **Module:** Quotation
* **Feature Name:** Quotation List
* **Short Description / Hint:** View all created quotations with ability to edit, delete, update details, or convert to sales invoice.
* **Navigation Path:** `Left Sidebar -> Quotation -> Quotation List`
* **Available Actions:** Edit, Delete, Convert to Invoice, View, Print, Export
* **Related Screenshot:** `quotations-2.png` *(Original: `screen-shots/quotation_list.png`)*

![Quotation List](downloaded_images/quotations-2.png)

---

## <a id="sales"></a>Sales

### 1. POS (Point of Sale Interface)

* **Module:** Sales
* **Feature Name:** POS (Point of Sale Interface)
* **Short Description / Hint:** High-speed retail billing screen. Select customer, search or scan item barcodes, adjust sales quantities, view GST%, apply instant discounts, put sales on hold, or trigger payment.
* **Navigation Path:** `Sales -> POS`
* **Available Actions:** Select Customer, Search/Scan Item, Hold Bill, Multiple Pay, Cash Pay, Cancel
* **Related Screenshot:** `sales-1.png` *(Original: `screen-shots/pos.png`)*

![POS (Point of Sale Interface)](downloaded_images/sales-1.png)

---

### 2. POS Payment Modal

* **Module:** Sales
* **Feature Name:** POS Payment Modal
* **Short Description / Hint:** Payment popup allowing split tender (Cash, Credit Card, Cheque), cash tender calculation with change return, discount entry, and payment notes.
* **Navigation Path:** `Sales -> POS -> Click Multiple Pay / Payment Button`
* **Available Actions:** Enter Tendered Amount, Add Payment Row, Select Payment Type, Submit Payment, Close
* **Related Screenshot:** `sales-2.png` *(Original: `screen-shots/pos-payment.png`)*

![POS Payment Modal](downloaded_images/sales-2.png)

---

### 3. Detailed Sales Entry

* **Module:** Sales
* **Feature Name:** Detailed Sales Entry
* **Short Description / Hint:** Standard backend sales entry form with complete invoice parameters including billing address, shipping details, warehouse selection, line items with HSN, and automatic SMS dispatch.
* **Navigation Path:** `Sales -> New Sales`
* **Available Actions:** Save, Quick Add Customer, Add Item Rows, Apply Discount, Other Charges, Save & Print
* **Related Screenshot:** `sales-3.png` *(Original: `screen-shots/sales-add.png`)*

![Detailed Sales Entry](downloaded_images/sales-3.png)

---

### 4. Sales List

* **Module:** Sales
* **Feature Name:** Sales List
* **Short Description / Hint:** View all sales invoices with payment status, delivery status, and management actions.
* **Navigation Path:** `Sales -> Sales List`
* **Available Actions:** Edit, Delete, View Invoice, Pay Now, View Payments, POS Print, Search, Export
* **Related Screenshot:** `sales-4.png` *(Original: `screen-shots/sales-list.png`)*

![Sales List](downloaded_images/sales-4.png)

---

### 5. Sales Invoice View

* **Module:** Sales
* **Feature Name:** Sales Invoice View
* **Short Description / Hint:** Full standard A4 sales invoice with company branding, GST breakups, customer info, itemized table, bank account details, terms & conditions.
* **Navigation Path:** `Sales -> Sales List -> View Invoice`
* **Available Actions:** Print, PDF, Send SMS, Close
* **Related Screenshot:** `sales-5.png` *(Original: `screen-shots/sales-invoice.png`)*

![Sales Invoice View](downloaded_images/sales-5.png)

---

### 6. Sales Invoice PDF

* **Module:** Sales
* **Feature Name:** Sales Invoice PDF
* **Short Description / Hint:** Formatted PDF document ready for printing or email/WhatsApp sharing.
* **Navigation Path:** `Sales -> Sales List -> Action -> PDF`
* **Available Actions:** Download PDF, Print
* **Related Screenshot:** `sales-6.png` *(Original: `screen-shots/sales_invoice_pdf.png`)*

![Sales Invoice PDF](downloaded_images/sales-6.png)

---

### 7. POS Thermal Receipt

* **Module:** Sales
* **Feature Name:** POS Thermal Receipt
* **Short Description / Hint:** Compact 80mm/58mm thermal receipt format designed for POS thermal slip printers.
* **Navigation Path:** `Sales -> POS -> Print POS Receipt (or Sales List -> POS Print)`
* **Available Actions:** Print Thermal Slip, Close
* **Related Screenshot:** `sales-7.png` *(Original: `screen-shots/sales-pos-invoice.png`)*

![POS Thermal Receipt](downloaded_images/sales-7.png)

---

### 8. Pay Sales Payment

* **Module:** Sales
* **Feature Name:** Pay Sales Payment
* **Short Description / Hint:** Modal to receive payments against partial or unpaid sales invoices.
* **Navigation Path:** `Sales -> Sales List -> Click on Action Button -> Click on Pay now`
* **Available Actions:** Enter Payment Amount, Select Payment Type, Enter Payment Note, Save, Close
* **Related Screenshot:** `sales-8.png` *(Original: `screen-shots/pay-sales-payment.png`)*

![Pay Sales Payment](downloaded_images/sales-8.png)

---

### 9. View Sales Payments

* **Module:** Sales
* **Feature Name:** View Sales Payments
* **Short Description / Hint:** Displays complete payment history for an invoice with date, payment mode, amount, notes, and receipt printing.
* **Navigation Path:** `Sales -> Sales List -> Click on Action Button -> Click on View Payments`
* **Available Actions:** Delete Payment, Print Receipt, Close
* **Related Screenshot:** `sales-9.png` *(Original: `screen-shots/view-sales-payments.png`)*

![View Sales Payments](downloaded_images/sales-9.png)

---

## <a id="sales-return"></a>Sales Return

### 1. Detailed Sales Return Entry

* **Module:** Sales Return
* **Feature Name:** Detailed Sales Return Entry
* **Short Description / Hint:** Record customer sales return. Select customer, items returned, available quantity, return quantity, UQC, tax, and notes.
* **Navigation Path:** `Sales -> Sales Return List -> New Sales Return`
* **Available Actions:** Save, Search Items, Clear, Close
* **Related Screenshot:** `sales-return-1.png` *(Original: `screen-shots/sales-return-add.png`)*

![Detailed Sales Return Entry](downloaded_images/sales-return-1.png)

---

### 2. Sales Return List

* **Module:** Sales Return
* **Feature Name:** Sales Return List
* **Short Description / Hint:** View all sales return vouchers and manage entries using Delete and Edit actions.
* **Navigation Path:** `Sales -> Sales Return List`
* **Available Actions:** Edit, Delete, View Invoice, Pay Now, View Payments, Search, Export
* **Related Screenshot:** `sales-return-2.png` *(Original: `screen-shots/sales-return-list.png`)*

![Sales Return List](downloaded_images/sales-return-2.png)

---

### 3. Sales Return Invoice View

* **Module:** Sales Return
* **Feature Name:** Sales Return Invoice View
* **Short Description / Hint:** Standard credit note / sales return invoice presentation.
* **Navigation Path:** `Sales -> Sales Return List -> View Invoice`
* **Available Actions:** Print, Generate PDF, Close
* **Related Screenshot:** `sales-return-3.png` *(Original: `screen-shots/sales-return-invoice.png`)*

![Sales Return Invoice View](downloaded_images/sales-return-3.png)

---

### 4. Sales Return Invoice PDF

* **Module:** Sales Return
* **Feature Name:** Sales Return Invoice PDF
* **Short Description / Hint:** Printable PDF document of the customer sales return credit note.
* **Navigation Path:** `Sales -> Sales Return List -> Action -> PDF`
* **Available Actions:** Download PDF, Print
* **Related Screenshot:** `sales-return-4.png` *(Original: `screen-shots/sales_return_invoice_pdf.png`)*

![Sales Return Invoice PDF](downloaded_images/sales-return-4.png)

---

### 5. Pay Sales Return Payment

* **Module:** Sales Return
* **Feature Name:** Pay Sales Return Payment
* **Short Description / Hint:** Modal to issue refund payments to customers for approved returns.
* **Navigation Path:** `Sales -> Sales Return List -> Click on Action Button -> Click on Pay now`
* **Available Actions:** Enter Refund Amount, Select Payment Type, Enter Note, Save, Close
* **Related Screenshot:** `sales-return-5.png` *(Original: `screen-shots/pay-sales-return-payment.png`)*

![Pay Sales Return Payment](downloaded_images/sales-return-5.png)

---

### 6. View Sales Return Payments

* **Module:** Sales Return
* **Feature Name:** View Sales Return Payments
* **Short Description / Hint:** Displays complete audit trail of refund transactions for a sales return.
* **Navigation Path:** `Sales -> Sales Return List -> Click on Action Button -> Click on View Payments`
* **Available Actions:** Delete Payment, Print Receipt, Close
* **Related Screenshot:** `sales-return-6.png` *(Original: `screen-shots/view-sales-return-payments.png`)*

![View Sales Return Payments](downloaded_images/sales-return-6.png)

---

## <a id="expenses"></a>Expenses

### 1. New Expense Category

* **Module:** Expenses
* **Feature Name:** New Expense Category
* **Short Description / Hint:** Enter Category Name and Description to classify operational expenses.
* **Navigation Path:** `Expense -> New Expense Category`
* **Available Actions:** Save, Close
* **Related Screenshot:** `expenses-1.png` *(Original: `screen-shots/expense_category.png`)*

![New Expense Category](downloaded_images/expenses-1.png)

---

### 2. Expense Category List

* **Module:** Expenses
* **Feature Name:** Expense Category List
* **Short Description / Hint:** View all configured expense categories with edit and delete capabilities.
* **Navigation Path:** `Expense -> Expense Category List`
* **Available Actions:** Edit, Delete, Search, Export
* **Related Screenshot:** `expenses-2.png` *(Original: `screen-shots/expense_category_list.png`)*

![Expense Category List](downloaded_images/expenses-2.png)

---

### 3. New Expense Entry

* **Module:** Expenses
* **Feature Name:** New Expense Entry
* **Short Description / Hint:** Record operating expenses. Select date, expense category, expense for, amount, reference number, and notes.
* **Navigation Path:** `Expense -> New Expense`
* **Available Actions:** Save, Close
* **Related Screenshot:** `expenses-3.png` *(Original: `screen-shots/expense_add.png`)*

![New Expense Entry](downloaded_images/expenses-3.png)

---

### 4. Expense List

* **Module:** Expenses
* **Feature Name:** Expense List
* **Short Description / Hint:** View and filter all recorded business expenses with category breakdown.
* **Navigation Path:** `Expense -> Expense List`
* **Available Actions:** Edit, Delete, Search, Export
* **Related Screenshot:** `expenses-4.png` *(Original: `screen-shots/expenses_list.png`)*

![Expense List](downloaded_images/expenses-4.png)

---

## <a id="places"></a>Places

### 1. New Country

* **Module:** Places
* **Feature Name:** New Country
* **Short Description / Hint:** Adding a Country is an easy task. Enter Country name and click on Save button.
* **Navigation Path:** `Places -> New Country`
* **Available Actions:** Save, Close
* **Related Screenshot:** `places-1.png` *(Original: `screen-shots/country-add.png`)*

![New Country](downloaded_images/places-1.png)

---

### 2. Countries List

* **Module:** Places
* **Feature Name:** Countries List
* **Short Description / Hint:** View and manage configured countries.
* **Navigation Path:** `Places -> Country List`
* **Available Actions:** Edit, Delete, Search, Export
* **Related Screenshot:** `places-2.png` *(Original: `screen-shots/countrys-list.png`)*

![Countries List](downloaded_images/places-2.png)

---

### 3. New State

* **Module:** Places
* **Feature Name:** New State
* **Short Description / Hint:** Adding a State is an easy task. Enter State name, select Country, and click on Save button.
* **Navigation Path:** `Places -> New State`
* **Available Actions:** Save, Close
* **Related Screenshot:** `places-3.png` *(Original: `screen-shots/state-add.png`)*

![New State](downloaded_images/places-3.png)

---

### 4. States List

* **Module:** Places
* **Feature Name:** States List
* **Short Description / Hint:** View and manage configured states linked to countries.
* **Navigation Path:** `Places -> States List`
* **Available Actions:** Edit, Delete, Search, Export
* **Related Screenshot:** `places-4.png` *(Original: `screen-shots/states-list.png`)*

![States List](downloaded_images/places-4.png)

---

## <a id="users"></a>Users

### 1. Roles List

* **Module:** Users
* **Feature Name:** Roles List
* **Short Description / Hint:** View all user roles and manage access permissions via Edit and Delete actions.
* **Navigation Path:** `Users -> Roles List`
* **Available Actions:** Edit, Delete, Search, Export
* **Related Screenshot:** `users-1.png` *(Original: `screen-shots/roles_list.png`)*

![Roles List](downloaded_images/users-1.png)

---

### 2. New Role & Permissions

* **Module:** Users
* **Feature Name:** New Role & Permissions
* **Short Description / Hint:** Adding a Role is an easy task. Enter Role name, Description (optional), select granular permissions for each module (Users, Items, Sales, Purchases, Reports, etc.), and click Save.
* **Navigation Path:** `Users -> Roles List -> New Role`
* **Available Actions:** Select Permissions Checkboxes, Select All, Save, Close
* **Related Screenshot:** `users-2.png` *(Original: `screen-shots/create_role.png`)*

![New Role & Permissions](downloaded_images/users-2.png)

---

### 3. Create User

* **Module:** Users
* **Feature Name:** Create User
* **Short Description / Hint:** Adding a User is an easy task. Enter username, mobile number, email ID, role (Admin/Sales/Purchase), password, confirm password, and click Save.
* **Navigation Path:** `Users -> Create User (or Settings -> Create User)`
* **Available Actions:** Save, Close
* **Related Screenshot:** `users-3.png` *(Original: `screen-shots/create_user.png`)*

![Create User](downloaded_images/users-3.png)

---

### 4. Users List

* **Module:** Users
* **Feature Name:** Users List
* **Short Description / Hint:** View all system users, check assigned roles, and toggle active/inactive status (Enable or Disable Users).
* **Navigation Path:** `Users -> Users List (or Settings -> Users List)`
* **Available Actions:** Edit, Delete, Toggle Active/Inactive Status, Search, Export
* **Related Screenshot:** `users-4.png` *(Original: `screen-shots/users_list.png`)*

![Users List](downloaded_images/users-4.png)

---

## <a id="sms"></a>SMS

### 1. SMS API Configuration (HTTP Gateway)

* **Module:** SMS
* **Feature Name:** SMS API Configuration (HTTP Gateway)
* **Short Description / Hint:** Configure generic HTTP SMS Gateway with API endpoint URL, HTTP method, and query parameters.
* **Navigation Path:** `SMS -> SMS API`
* **Available Actions:** Save, Test SMS, Close
* **Related Screenshot:** `sms-1.png` *(Original: `screen-shots/sms_api.png`)*

![SMS API Configuration (HTTP Gateway)](downloaded_images/sms-1.png)

---

### 2. Twilio SMS API Configuration

* **Module:** SMS
* **Feature Name:** Twilio SMS API Configuration
* **Short Description / Hint:** Configure Twilio cloud messaging credentials including Account SID, Auth Token, and Twilio Sender Phone Number.
* **Navigation Path:** `SMS -> Twilio SMS API`
* **Available Actions:** Save, Test SMS, Close
* **Related Screenshot:** `sms-2.png` *(Original: `screen-shots/sms_api_2.png`)*

![Twilio SMS API Configuration](downloaded_images/sms-2.png)

---

### 3. SMS Templates

* **Module:** SMS
* **Feature Name:** SMS Templates
* **Short Description / Hint:** Configure customizable SMS templates for automated events like Invoice Generation, Customer Due Reminder, and Purchase Notifications.
* **Navigation Path:** `SMS -> SMS Templates`
* **Available Actions:** Edit Template, Insert Placeholders, Save
* **Related Screenshot:** `sms-3.png` *(Original: `screen-shots/sms_templates.png`)*

![SMS Templates](downloaded_images/sms-3.png)

---

### 4. Send Manual SMS

* **Module:** SMS
* **Feature Name:** Send Manual SMS
* **Short Description / Hint:** Manually compose and send ad-hoc SMS text messages to customers or suppliers.
* **Navigation Path:** `SMS -> Send SMS`
* **Available Actions:** Select Customer/Supplier, Type Message, Send SMS, Clear
* **Related Screenshot:** `sms-4.png` *(Original: `screen-shots/send_sms.png`)*

![Send Manual SMS](downloaded_images/sms-4.png)

---

## <a id="warehouse"></a>Warehouse

### 1. Create Warehouse

* **Module:** Warehouse
* **Feature Name:** Create Warehouse
* **Short Description / Hint:** Create warehouses/stores. Enter warehouse name, mobile (optional), email (optional), address, and status.
* **Navigation Path:** `Left Sidebar -> Warehouse -> Add Warehouse`
* **Available Actions:** Save, Close
* **Related Screenshot:** `warehouse-1.png` *(Original: `screen-shots/create_warehouse.png`)*

![Create Warehouse](downloaded_images/warehouse-1.png)

---

### 2. Warehouse List

* **Module:** Warehouse
* **Feature Name:** Warehouse List
* **Short Description / Hint:** View and manage all registered warehouses with options to edit or delete store locations.
* **Navigation Path:** `Left Sidebar -> Warehouse -> Warehouse List`
* **Available Actions:** Edit, Delete, Search, Export
* **Related Screenshot:** `warehouse-2.png` *(Original: `screen-shots/warehouse_list.png`)*

![Warehouse List](downloaded_images/warehouse-2.png)

---

## <a id="stock-transfer"></a>Stock Transfer

### 1. New Stock Transfer

* **Module:** Stock Transfer
* **Feature Name:** New Stock Transfer
* **Short Description / Hint:** Transfer item stock from one warehouse to another warehouse. Select Source Warehouse, Destination Warehouse, search items, enter transfer quantities, and click Save.
* **Navigation Path:** `Left Sidebar -> Stock Transfer -> New Stock Transfer`
* **Available Actions:** Select Warehouses, Search Items, Enter Transfer Quantities, Save, Close
* **Related Screenshot:** `stock-transfer-1.png` *(Original: `screen-shots/stock_transfer.png`)*

![New Stock Transfer](downloaded_images/stock-transfer-1.png)

---

### 2. Stock Transfer List

* **Module:** Stock Transfer
* **Feature Name:** Stock Transfer List
* **Short Description / Hint:** View and audit all stock movement transactions between warehouses.
* **Navigation Path:** `Left Sidebar -> Stock Transfer -> Stock Transfer List`
* **Available Actions:** Edit, Delete, View, Search, Export
* **Related Screenshot:** `stock-transfer-2.png` *(Original: `screen-shots/stock_transfer_list.png`)*

![Stock Transfer List](downloaded_images/stock-transfer-2.png)

---

## <a id="stock-adjustment"></a>Stock Adjustment

### 1. New Stock Adjustment

* **Module:** Stock Adjustment
* **Feature Name:** New Stock Adjustment
* **Short Description / Hint:** Reconcile inventory variances (damage, loss, physical count corrections). Select warehouse, search items, enter adjusted stock (+/-), and click Save.
* **Navigation Path:** `Left Sidebar -> Stock Adjustment -> New Stock Adjustment`
* **Available Actions:** Select Warehouse, Search Items, Enter Adjustment Quantity, Save, Close
* **Related Screenshot:** `stock-adjustment-1.png` *(Original: `screen-shots/stock_adjustment.png`)*

![New Stock Adjustment](downloaded_images/stock-adjustment-1.png)

---

### 2. Stock Adjustment List

* **Module:** Stock Adjustment
* **Feature Name:** Stock Adjustment List
* **Short Description / Hint:** Audit trail of all recorded inventory stock adjustments.
* **Navigation Path:** `Left Sidebar -> Stock Adjustment -> Stock Adjustment List`
* **Available Actions:** Edit, Delete, View, Search, Export
* **Related Screenshot:** `stock-adjustment-2.png` *(Original: `screen-shots/stock_adjustment_list.png`)*

![Stock Adjustment List](downloaded_images/stock-adjustment-2.png)

---

## <a id="settings"></a>Settings

### 1. Company Profile Settings - 1 (Identity & Branding)

* **Module:** Settings
* **Feature Name:** Company Profile Settings - 1 (Identity & Branding)
* **Short Description / Hint:** Configure core company details: Company Name, Legal Business Name, and upload Company Brand Logo.
* **Navigation Path:** `Settings -> Company Profile`
* **Available Actions:** Upload Logo, Save
* **Related Screenshot:** `settings-1.png` *(Original: `screen-shots/company_profile.png`)*

![Company Profile Settings - 1 (Identity & Branding)](downloaded_images/settings-1.png)

---

### 2. Company Profile Settings - 2 (Address & Contact)

* **Module:** Settings
* **Feature Name:** Company Profile Settings - 2 (Address & Contact)
* **Short Description / Hint:** Configure registered business address, country, state, city, postcode, mobile, and support email.
* **Navigation Path:** `Settings -> Company Profile`
* **Available Actions:** Save
* **Related Screenshot:** `settings-2.png` *(Original: `screen-shots/company_profile_2.png`)*

![Company Profile Settings - 2 (Address & Contact)](downloaded_images/settings-2.png)

---

### 3. Company Profile Settings - 3 (Tax & GST Details)

* **Module:** Settings
* **Feature Name:** Company Profile Settings - 3 (Tax & GST Details)
* **Short Description / Hint:** Configure GST number, State code, PAN/Tax ID, and invoice tax display formats.
* **Navigation Path:** `Settings -> Company Profile`
* **Available Actions:** Save
* **Related Screenshot:** `settings-3.png` *(Original: `screen-shots/company_profile_3.png`)*

![Company Profile Settings - 3 (Tax & GST Details)](downloaded_images/settings-3.png)

---

### 4. Company Profile Settings - 4 (Sales & Invoice Defaults)

* **Module:** Settings
* **Feature Name:** Company Profile Settings - 4 (Sales & Invoice Defaults)
* **Short Description / Hint:** Set default sales discount, default terms and conditions, bank details for invoice footer, and invoice numbering prefix.
* **Navigation Path:** `Settings -> Company Profile`
* **Available Actions:** Save
* **Related Screenshot:** `settings-4.png` *(Original: `screen-shots/company_profile_4.png`)*

![Company Profile Settings - 4 (Sales & Invoice Defaults)](downloaded_images/settings-4.png)

---

### 5. Site Settings

* **Module:** Settings
* **Feature Name:** Site Settings
* **Short Description / Hint:** Configure system-wide application preferences: Site Name, Default Language, Date Format, Timezone, Currency, and UI Theme Skin.
* **Navigation Path:** `Settings -> Site Settings`
* **Available Actions:** Save
* **Related Screenshot:** `settings-5.png` *(Original: `screen-shots/site_settings1.png`)*

![Site Settings](downloaded_images/settings-5.png)

---

### 6. Tax Add

* **Module:** Settings
* **Feature Name:** Tax Add
* **Short Description / Hint:** Create new tax rates with Tax Name and Tax Percentage (e.g., GST 5%, VAT 10%).
* **Navigation Path:** `Settings -> Tax -> New Tax`
* **Available Actions:** Save, Close
* **Related Screenshot:** `settings-6.png` *(Original: `screen-shots/tax_add.png`)*

![Tax Add](downloaded_images/settings-6.png)

---

### 7. Tax Group Add

* **Module:** Settings
* **Feature Name:** Tax Group Add
* **Short Description / Hint:** Create compound tax groups combining multiple sub-taxes (e.g., GST 18% = CGST 9% + SGST 9%).
* **Navigation Path:** `Settings -> Tax -> New Tax Group`
* **Available Actions:** Select Sub-Taxes, Save, Close
* **Related Screenshot:** `settings-7.png` *(Original: `screen-shots/tax_group_add.png`)*

![Tax Group Add](downloaded_images/settings-7.png)

---

### 8. Tax List & Tax Group List

* **Module:** Settings
* **Feature Name:** Tax List & Tax Group List
* **Short Description / Hint:** View and manage all active tax rates and composite tax groups.
* **Navigation Path:** `Settings -> Tax -> Tax List`
* **Available Actions:** Edit, Delete, Search, Export
* **Related Screenshot:** `settings-8.png` *(Original: `screen-shots/tax_list.png`)*

![Tax List & Tax Group List](downloaded_images/settings-8.png)

---

### 9. Unit Add

* **Module:** Settings
* **Feature Name:** Unit Add
* **Short Description / Hint:** Add units of measurement (e.g., Pieces, Kilogram, Box, Meter) with Unit Name and Description.
* **Navigation Path:** `Settings -> Units -> New Unit`
* **Available Actions:** Save, Close
* **Related Screenshot:** `settings-9.png` *(Original: `screen-shots/unit_add.png`)*

![Unit Add](downloaded_images/settings-9.png)

---

### 10. Units List

* **Module:** Settings
* **Feature Name:** Units List
* **Short Description / Hint:** View and manage all product measurement units.
* **Navigation Path:** `Settings -> Units -> Units List`
* **Available Actions:** Edit, Delete, Search, Export
* **Related Screenshot:** `settings-10.png` *(Original: `screen-shots/units_list.png`)*

![Units List](downloaded_images/settings-10.png)

---

### 11. Payment Types Add

* **Module:** Settings
* **Feature Name:** Payment Types Add
* **Short Description / Hint:** Create payment methods (e.g., Cash, Card, Bank Transfer, UPI, Cheque).
* **Navigation Path:** `Settings -> Payment Types -> New Payment Type`
* **Available Actions:** Save, Close
* **Related Screenshot:** `settings-11.png` *(Original: `screen-shots/payment_types_add.png`)*

![Payment Types Add](downloaded_images/settings-11.png)

---

### 12. Payment Types List

* **Module:** Settings
* **Feature Name:** Payment Types List
* **Short Description / Hint:** View and manage accepted payment methods.
* **Navigation Path:** `Settings -> Payment Types -> Payment Types List`
* **Available Actions:** Edit, Delete, Search, Export
* **Related Screenshot:** `settings-12.png` *(Original: `screen-shots/payment_types_list.png`)*

![Payment Types List](downloaded_images/settings-12.png)

---

### 13. Currency Add

* **Module:** Settings
* **Feature Name:** Currency Add
* **Short Description / Hint:** Add currencies with Currency Name, Currency Code (USD, BDT, INR, EUR), and Symbol ($).
* **Navigation Path:** `Settings -> Currency -> New Currency`
* **Available Actions:** Save, Close
* **Related Screenshot:** `settings-13.png` *(Original: `screen-shots/currency_add.png`)*

![Currency Add](downloaded_images/settings-13.png)

---

### 14. Currency List

* **Module:** Settings
* **Feature Name:** Currency List
* **Short Description / Hint:** View and manage supported system currencies.
* **Navigation Path:** `Settings -> Currency -> Currency List`
* **Available Actions:** Edit, Delete, Search, Export
* **Related Screenshot:** `settings-14.png` *(Original: `screen-shots/currency_list.png`)*

![Currency List](downloaded_images/settings-14.png)

---

### 15. Change Password

* **Module:** Settings
* **Feature Name:** Change Password
* **Short Description / Hint:** Update account authentication credentials. Enter Current Password, New Password, and Confirm Password.
* **Navigation Path:** `Settings -> Change Password`
* **Available Actions:** Save, Close
* **Related Screenshot:** `settings-15.png` *(Original: `screen-shots/change_password.png`)*

![Change Password](downloaded_images/settings-15.png)

---

## <a id="full-group-by-check"></a>Full Group By Check

### 1. SQL Mode Verification (Correct Configuration)

* **Module:** Full Group By Check
* **Feature Name:** SQL Mode Verification (Correct Configuration)
* **Short Description / Hint:** Shows the expected valid database configuration where MySQL ONLY_FULL_GROUP_BY mode is disabled for compatibility with aggregate report queries.
* **Navigation Path:** `Server / Database Settings -> SQL Mode Check`
* **Available Actions:** Not visible in the downloaded screenshot
* **Related Screenshot:** `full-group-by-1.png` *(Original: `screen-shots/full_group_by_valid.png`)*

![SQL Mode Verification (Correct Configuration)](downloaded_images/full-group-by-1.png)

---

### 2. SQL Mode Verification (Invalid Configuration)

* **Module:** Full Group By Check
* **Feature Name:** SQL Mode Verification (Invalid Configuration)
* **Short Description / Hint:** Displays the error condition when ONLY_FULL_GROUP_BY is active in MySQL mode, causing SQL syntax failure in group by operations.
* **Navigation Path:** `Server / Database Settings -> SQL Mode Check`
* **Available Actions:** Not visible in the downloaded screenshot
* **Related Screenshot:** `full-group-by-2.png` *(Original: `screen-shots/full_group_by.png`)*

![SQL Mode Verification (Invalid Configuration)](downloaded_images/full-group-by-2.png)

---

### 3. SQL Mode Command Execution

* **Module:** Full Group By Check
* **Feature Name:** SQL Mode Command Execution
* **Short Description / Hint:** Shows the SQL command `SET GLOBAL sql_mode=(SELECT REPLACE(@@sql_mode,'ONLY_FULL_GROUP_BY',''));` required to resolve the full group by restriction in MySQL.
* **Navigation Path:** `Database Administration -> SQL Execution Console`
* **Available Actions:** Execute SQL Query, Restart Server (Apache & MySQL)
* **Related Screenshot:** `full-group-by-3.png` *(Original: `screen-shots/full_group_by_command.png`)*

![SQL Mode Command Execution](downloaded_images/full-group-by-3.png)

---

