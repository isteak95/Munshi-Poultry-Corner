import dotenv from "dotenv";
dotenv.config();

async function testApi() {
  const loginRes = await fetch("http://localhost:5000/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@gmail.com", password: "123456" }),
  });
  const loginData = await loginRes.json();
  const token = loginData.data?.token;

  const bookRes = await fetch("http://localhost:5000/api/v1/accounts/6ae5a75a42d8d3634c29e6a0/book", {
    headers: {
      Authorization: `Bearer ${token}`,
      "x-business-type": "poultry",
    },
  });
  const bookData = await bookRes.json();
  console.log("Book success:", bookData.success);
  console.log("Ledger entries count:", bookData.data?.ledger?.length);
  console.log("Returned currentBalance:", bookData.data?.currentBalance);
}

testApi();

