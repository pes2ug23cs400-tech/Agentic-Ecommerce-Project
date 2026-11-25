export default function AddressCard({ a }) {
  return (
    <address className="mb-0">
      <strong>{a.fullName}</strong><br />
      {a.address}<br />
      {a.city}, {a.state} {a.pincode}<br />
      {a.country} · {a.phoneNumber}
    </address>
  );
}
