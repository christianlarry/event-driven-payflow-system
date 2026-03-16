# Alur Aplikasi: Dari Order Sampai Payment

Dokumen ini menjelaskan alur aplikasi PayFlow dari sisi user dan sisi sistem, mulai dari submit order hingga pembayaran selesai atau gagal. Fokus utama adalah kejelasan user flow dalam arsitektur event-driven.

## 1. Tujuan dan Ruang Lingkup

### Tujuan
- Menjelaskan apa yang dialami user saat checkout.
- Menjelaskan proses asynchronous antar service (Order, Inventory, Payment).
- Menjelaskan status order pada setiap tahap.

### Ruang Lingkup
- Endpoint utama: `POST /api/v1/orders` dan `GET /api/v1/orders/{order_id}`.
- Event utama: `order.created`, `inventory.reserved`, `payment.completed`, `payment.failed`.
- Skenario utama: sukses, stok tidak cukup, pembayaran gagal, timeout/payment retry.

## 2. Aktor dan Tanggung Jawab

- User Client (Web/Mobile): mengirim checkout, lalu memantau status order.
- API Gateway: pintu masuk API eksternal.
- Order Service: membuat order awal dan mengelola lifecycle status order.
- Inventory Service: reservasi stok.
- Payment Service: proses pembayaran + idempotency check.
- Notification Service: kirim notifikasi berdasarkan event.

## 3. Status Order yang Dilihat User

Status order yang bisa dipoll melalui `GET /orders/{order_id}`:

- `PENDING`: order sudah diterima, menunggu proses internal.
- `PROCESSING`: stok sudah direservasi, pembayaran sedang diproses.
- `COMPLETED`: pembayaran sukses, order selesai.
- `CANCELLED`: stok gagal direservasi atau pembayaran gagal.

## 4. User Flow Utama (Happy Path)

Berikut alur yang terjadi jika semuanya berjalan normal.

1. User menekan tombol checkout.
2. Client mengirim `POST /api/v1/orders` berisi `customer_id`, daftar item, dan `payment_method_id`.
3. API Gateway meneruskan request ke Order Service.
4. Order Service memvalidasi payload. Jika valid:
   - simpan order dengan status awal `PENDING`.
   - simpan item order.
   - publish event `order.created`.
5. Client langsung menerima `202 Accepted` dengan `order_id` dan status `PENDING`.
6. Inventory Service consume `order.created`, cek dan reserve stok:
   - jika berhasil reserve, publish `inventory.reserved`.
7. Order Service dapat memindahkan status internal ke `PROCESSING` setelah stok terkonfirmasi.
8. Payment Service consume `inventory.reserved`, lakukan idempotency check (Redis), lalu charge ke payment gateway.
9. Jika charge berhasil, Payment Service publish `payment.completed`.
10. Order Service consume `payment.completed`, update status order jadi `COMPLETED`.
11. Notification Service consume event terkait dan mengirim notifikasi ke user.
12. User melakukan polling `GET /api/v1/orders/{order_id}` sampai status menjadi `COMPLETED`.

## 5. User Flow Alternatif (Failure Path)

### 5.1 Stok Tidak Cukup
1. User submit order dan tetap menerima `202 Accepted` (status awal `PENDING`).
2. Inventory Service gagal reserve stok (out of stock).
3. Order dibatalkan melalui mekanisme event dan status menjadi `CANCELLED`.
4. Saat user polling status, user melihat `CANCELLED`.
5. Aksi user: ubah cart (kurangi item) lalu checkout ulang.

### 5.2 Pembayaran Ditolak
1. Stok berhasil reserve dan order masuk `PROCESSING`.
2. Payment Service gagal charge dan publish `payment.failed` (contoh: `insufficient_funds`).
3. Order Service update order menjadi `CANCELLED`.
4. Inventory Service melakukan kompensasi: release reservation stok.
5. Saat polling, user melihat `CANCELLED` dan diminta ganti metode pembayaran.

### 5.3 Payment Gateway Timeout
1. User tetap menerima `202 Accepted` di awal.
2. Payment Service mengalami timeout ke provider eksternal.
3. Sistem menjalankan retry dengan exponential backoff.
4. Selama retry, order tetap di `PROCESSING`.
5. Hasil akhir:
   - jika retry sukses: `COMPLETED`.
   - jika retry gagal terus: `CANCELLED`.

## 6. Kontrak Respons yang Dirasakan User

### 6.1 Saat Submit Order

`POST /api/v1/orders` mengembalikan `202 Accepted`:

```json
{
  "status": "success",
  "message": "Order accepted and is pending processing.",
  "data": {
    "order_id": "ord_abc123",
    "status": "PENDING",
    "estimated_total": 300.0
  }
}
```

### 6.2 Saat Polling Status

`GET /api/v1/orders/{order_id}` mengembalikan status terkini (`PENDING`, `PROCESSING`, `COMPLETED`, `CANCELLED`).

## 7. Sequence Diagram End-to-End

```mermaid
sequenceDiagram
    participant U as User Client
    participant G as API Gateway
    participant O as Order Service
    participant I as Inventory Service
    participant P as Payment Service
    participant N as Notification Service
    participant MQ as RabbitMQ

    U->>G: POST /api/v1/orders
    G->>O: Forward request
    O->>O: Validate + create order (PENDING)
    O->>MQ: Publish order.created
    O-->>G: 202 Accepted + order_id
    G-->>U: 202 Accepted + PENDING

    MQ->>I: order.created
    I->>I: Reserve stock
    I->>MQ: Publish inventory.reserved

    MQ->>P: inventory.reserved
    P->>P: Idempotency check (Redis)
    P->>P: Charge payment gateway

    alt Payment success
        P->>MQ: Publish payment.completed
        MQ->>O: payment.completed
        O->>O: Update status -> COMPLETED
        MQ->>N: payment.completed
        N->>N: Send user notification
    else Payment failed
        P->>MQ: Publish payment.failed
        MQ->>O: payment.failed
        O->>O: Update status -> CANCELLED
        MQ->>I: payment.failed
        I->>I: Release stock reservation
        MQ->>N: payment.failed
        N->>N: Send failure notification
    end

    U->>G: GET /api/v1/orders/{order_id}
    G->>O: Fetch latest status
    O-->>G: COMPLETED or CANCELLED
    G-->>U: Latest order status
```

## 8. Mapping Status ke Tindakan User

| Status | Arti untuk User | Tindakan UI yang Disarankan |
| :--- | :--- | :--- |
| `PENDING` | Order diterima, proses backend belum selesai | Tampilkan "Pesanan diterima, sedang diproses" + loading state |
| `PROCESSING` | Stok sudah aman, pembayaran sedang berjalan | Tampilkan progress "Pembayaran diproses" |
| `COMPLETED` | Checkout sukses | Tampilkan halaman sukses + nomor order |
| `CANCELLED` | Checkout gagal | Tampilkan alasan umum + CTA ulang checkout |

## 9. Prinsip UX yang Wajib untuk Flow Ini

- Gunakan pola asynchronous UX: jangan menunggu request checkout selesai total sebelum memberi feedback ke user.
- Setelah menerima `202`, simpan `order_id` di client untuk polling.
- Lakukan polling status dengan interval terukur (misalnya 2-5 detik) sampai status terminal (`COMPLETED` atau `CANCELLED`).
- Tampilkan pesan error yang actionable saat `CANCELLED` (contoh: ganti metode pembayaran, cek ulang stok).

## 10. Ringkasan Singkat

PayFlow menggunakan alur asynchronous: user submit order dan langsung mendapat `PENDING`, lalu proses stok dan payment berjalan via event RabbitMQ. User memantau perubahan status order sampai hasil akhir `COMPLETED` atau `CANCELLED`. Dengan pola ini, sistem tetap responsif, lebih tahan gangguan, dan tetap menjaga konsistensi proses bisnis lintas service.
