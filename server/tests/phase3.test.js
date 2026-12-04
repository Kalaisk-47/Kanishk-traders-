const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");

const createApp = require("../app");
const ownerModel = require("../models/ownerModel");
const customerModel = require("../models/customerModel");
const { signOwnerToken } = require("../utils/jwt");
const { normalizePhone } = require("../utils/customerValidation");

process.env.JWT_SECRET = "test-only-secret-key-at-least-32-chars";
process.env.JWT_EXPIRES_IN = "1h";

function startTestServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${port}`
      });
    });
  });
}

test("Phase 3 customer APIs enforce auth, validation, search, profile, edit, archive, and restore", async () => {
  const originalOwnerFindById = ownerModel.findOwnerById;
  const originalCreate = customerModel.createCustomer;
  const originalCounts = customerModel.getCustomerCounts;
  const originalList = customerModel.listCustomers;
  const originalSearch = customerModel.searchCustomers;
  const originalFindById = customerModel.findCustomerById;
  const originalUpdate = customerModel.updateCustomer;
  const originalSetActive = customerModel.setCustomerActiveStatus;

  // In-memory store simulating PostgreSQL customers table
  const store = [];
  let nextId = 1;

  ownerModel.findOwnerById = async (id) =>
    id === 1 ? { id: 1, username: "kanishk", created_at: "2026-12-04T08:00:00.000Z" } : null;

  customerModel.createCustomer = async ({ customer_name, phone_number, address }) => {
    const duplicate = store.find(
      (c) =>
        c.customer_name.trim().toLowerCase() === customer_name.trim().toLowerCase() &&
        normalizePhone(c.phone_number) === normalizePhone(phone_number)
    );
    if (duplicate) {
      const err = new Error("duplicate key");
      err.code = "23505";
      throw err;
    }

    const now = new Date().toISOString();
    const record = {
      id: nextId++,
      customer_name,
      phone_number,
      address,
      is_active: true,
      created_at: now,
      updated_at: now
    };
    store.push(record);
    return { ...record };
  };

  customerModel.getCustomerCounts = async () => ({
    activeCount: store.filter((c) => c.is_active).length,
    archivedCount: store.filter((c) => !c.is_active).length
  });

  customerModel.listCustomers = async ({ isActive = true, limit = 20, offset = 0 }) => {
    const matching = store.filter((c) => c.is_active === isActive).sort((a, b) => b.id - a.id);
    return {
      customers: matching.slice(offset, offset + limit),
      total: matching.length
    };
  };

  customerModel.searchCustomers = async ({ searchTerm, isActive = true, limit = 20, offset = 0 }) => {
    const term = String(searchTerm || "").trim().toLowerCase();
    const normTerm = normalizePhone(term);
    const idTerm = /^\d+$/.test(term.replace(/^#/, "")) ? Number(term.replace(/^#/, "")) : null;

    const matching = store
      .filter((c) => (typeof isActive === "boolean" ? c.is_active === isActive : true))
      .filter((c) => {
        if (!term) return true;
        return (
          c.customer_name.toLowerCase().includes(term) ||
          c.phone_number.toLowerCase().includes(term) ||
          normalizePhone(c.phone_number).includes(normTerm) ||
          (idTerm !== null && c.id === idTerm)
        );
      })
      .sort((a, b) => b.id - a.id);

    return {
      customers: matching.slice(offset, offset + limit),
      total: matching.length
    };
  };

  customerModel.findCustomerById = async (id) => {
    const found = store.find((c) => c.id === id);
    return found ? { ...found } : null;
  };

  customerModel.updateCustomer = async (id, { customer_name, phone_number, address }) => {
    const idx = store.findIndex((c) => c.id === id);
    if (idx === -1) return null;

    const duplicate = store.find(
      (c) =>
        c.id !== id &&
        c.customer_name.trim().toLowerCase() === customer_name.trim().toLowerCase() &&
        normalizePhone(c.phone_number) === normalizePhone(phone_number)
    );
    if (duplicate) {
      const err = new Error("duplicate key");
      err.code = "23505";
      throw err;
    }

    store[idx] = {
      ...store[idx],
      customer_name,
      phone_number,
      address,
      updated_at: new Date().toISOString()
    };
    return { ...store[idx] };
  };

  customerModel.setCustomerActiveStatus = async (id, isActive) => {
    const idx = store.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    store[idx] = {
      ...store[idx],
      is_active: isActive,
      updated_at: new Date().toISOString()
    };
    return { ...store[idx] };
  };

  const app = createApp();
  const { server, baseUrl } = await startTestServer(app);
  const authCookie = `kanishk_auth_token=${signOwnerToken({ id: 1, username: "kanishk" })}`;

  try {
    // Scenario 11: Unauthenticated requests must return 401
    for (const [method, endpoint] of [
      ["GET", "/api/customers"],
      ["GET", "/api/customers/archived"],
      ["GET", "/api/customers/search?q=ram"],
      ["GET", "/api/customers/1"],
      ["POST", "/api/customers"],
      ["PUT", "/api/customers/1"],
      ["PATCH", "/api/customers/1/archive"],
      ["PATCH", "/api/customers/1/restore"]
    ]) {
      const res = await fetch(`${baseUrl}${endpoint}`, { method });
      assert.equal(res.status, 401, `${method} ${endpoint} should require auth`);
    }

    // Scenario 2: Missing information returns 400
    const missingRes = await fetch(`${baseUrl}/api/customers`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: authCookie },
      body: JSON.stringify({ customer_name: "", phone_number: "9876543210" })
    });
    assert.equal(missingRes.status, 400);

    // Scenario 3: Invalid phone number returns 400
    for (const badPhone of ["abc123", "12345", "12345678901234567"]) {
      const badPhoneRes = await fetch(`${baseUrl}/api/customers`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: authCookie },
        body: JSON.stringify({ customer_name: "Ramesh Kumar", phone_number: badPhone })
      });
      assert.equal(badPhoneRes.status, 400);
    }

    // Scenario 1: Add new customer
    const create1 = await fetch(`${baseUrl}/api/customers`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: authCookie },
      body: JSON.stringify({
        customer_name: "Ramesh Kumar",
        phone_number: "+91 98765 43210",
        address: "Main Bazaar"
      })
    });
    assert.equal(create1.status, 201);
    const created1Body = await create1.json();
    assert.equal(created1Body.customer.id, 1);
    assert.equal(created1Body.customer.is_active, true);

    // Shared phone number for a different customer must be allowed
    const create2 = await fetch(`${baseUrl}/api/customers`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: authCookie },
      body: JSON.stringify({
        customer_name: "Suresh Kumar",
        phone_number: "9876543210"
      })
    });
    assert.equal(create2.status, 201);

    // Duplicate (same name + normalized phone) must be rejected with 409
    const dupRes = await fetch(`${baseUrl}/api/customers`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: authCookie },
      body: JSON.stringify({
        customer_name: "ramesh kumar",
        phone_number: "+91-98765-43210"
      })
    });
    assert.equal(dupRes.status, 409);

    // Scenario 4, 5, 6: Search by full name, partial name, phone, and ID
    const fullSearch = await fetch(`${baseUrl}/api/customers/search?q=Ramesh%20Kumar`, {
      headers: { Cookie: authCookie }
    });
    assert.equal(fullSearch.status, 200);
    assert.equal((await fullSearch.json()).customers.length, 1);

    const partialSearch = await fetch(`${baseUrl}/api/customers/search?q=kumar`, {
      headers: { Cookie: authCookie }
    });
    assert.equal(partialSearch.status, 200);
    assert.equal((await partialSearch.json()).customers.length, 2);

    const phoneSearch = await fetch(`${baseUrl}/api/customers/search?q=9876543210`, {
      headers: { Cookie: authCookie }
    });
    assert.equal(phoneSearch.status, 200);
    assert.equal((await phoneSearch.json()).customers.length, 2);

    const idSearch = await fetch(`${baseUrl}/api/customers/search?q=%232`, {
      headers: { Cookie: authCookie }
    });
    assert.equal(idSearch.status, 200);
    const idSearchBody = await idSearch.json();
    assert.equal(idSearchBody.customers[0].id, 2);

    // Scenario 7: Open customer profile + invalid ID handling
    const badIdRes = await fetch(`${baseUrl}/api/customers/not-a-number`, {
      headers: { Cookie: authCookie }
    });
    assert.equal(badIdRes.status, 400);

    const profileRes = await fetch(`${baseUrl}/api/customers/1`, {
      headers: { Cookie: authCookie }
    });
    assert.equal(profileRes.status, 200);
    const profileBody = await profileRes.json();
    assert.equal(profileBody.customer.customer_name, "Ramesh Kumar");

    // Scenario 8: Edit customer details
    const editRes = await fetch(`${baseUrl}/api/customers/1`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: authCookie },
      body: JSON.stringify({
        customer_name: "Rameshwar Kumar",
        phone_number: "9876543211",
        address: "Rice Mandi Lane 2"
      })
    });
    assert.equal(editRes.status, 200);
    const editBody = await editRes.json();
    assert.equal(editBody.customer.customer_name, "Rameshwar Kumar");
    assert.equal(editBody.customer.address, "Rice Mandi Lane 2");

    // Scenario 9: Archive customer -> hidden from active list, visible in archived list
    const archiveRes = await fetch(`${baseUrl}/api/customers/1/archive`, {
      method: "PATCH",
      headers: { Cookie: authCookie }
    });
    assert.equal(archiveRes.status, 200);
    assert.equal((await archiveRes.json()).customer.is_active, false);

    const activeList = await (await fetch(`${baseUrl}/api/customers`, { headers: { Cookie: authCookie } })).json();
    assert.equal(activeList.customers.length, 1);
    assert.equal(activeList.customers[0].id, 2);

    const archivedList = await (await fetch(`${baseUrl}/api/customers/archived`, { headers: { Cookie: authCookie } })).json();
    assert.equal(archivedList.customers.length, 1);
    assert.equal(archivedList.customers[0].id, 1);

    // Scenario 10: Restore archived customer
    const restoreRes = await fetch(`${baseUrl}/api/customers/1/restore`, {
      method: "PATCH",
      headers: { Cookie: authCookie }
    });
    assert.equal(restoreRes.status, 200);
    assert.equal((await restoreRes.json()).customer.is_active, true);

    const activeAfterRestore = await (await fetch(`${baseUrl}/api/customers`, { headers: { Cookie: authCookie } })).json();
    assert.equal(activeAfterRestore.customers.length, 2);

    // Permanent delete endpoint must not exist
    const deleteRes = await fetch(`${baseUrl}/api/customers/1`, {
      method: "DELETE",
      headers: { Cookie: authCookie }
    });
    assert.equal(deleteRes.status, 404);
  } finally {
    ownerModel.findOwnerById = originalOwnerFindById;
    customerModel.createCustomer = originalCreate;
    customerModel.getCustomerCounts = originalCounts;
    customerModel.listCustomers = originalList;
    customerModel.searchCustomers = originalSearch;
    customerModel.findCustomerById = originalFindById;
    customerModel.updateCustomer = originalUpdate;
    customerModel.setCustomerActiveStatus = originalSetActive;
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Frontend index.html uses PostgreSQL customer APIs without LocalStorage", () => {
  const html = fs.readFileSync(path.resolve(__dirname, "..", "..", "index.html"), "utf8");
  assert.equal(/localStorage|sessionStorage/i.test(html), false);
  assert.match(html, /\/api\/customers/);
  assert.match(html, /credentials:\s*"include"/);
});
