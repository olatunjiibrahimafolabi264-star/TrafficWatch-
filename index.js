const express = require("express");
const cors = require("cors");
const admin = require("firebase-admin");

const app = express();

app.use(cors({
  origin: "https://roadswatch.netlify.app",
  methods: ["GET", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));

app.use(express.json({ limit: "1mb" }));

// Firebase Admin initialization
if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  throw new Error("FIREBASE_SERVICE_ACCOUNT environment variable is missing");
}

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

// Verify Firebase login tokens
async function verifyAdmin(req, res, next) {
  try {
    const header = req.headers.authorization || "";

    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const token = header.slice(7);
    const decoded = await admin.auth().verifyIdToken(token);

    if (
      decoded.email !== "olatunjiibrahimafolabi264@gmail.com" ||
      decoded.email_verified !== true
    ) {
      return res.status(403).json({ error: "Admin access denied" });
    }

    req.adminUser = decoded;
    next();
  } catch (error) {
    console.error("Authentication error:", error.message);
    return res.status(401).json({ error: "Invalid or expired login session" });
  }
}

// Health check
app.get("/", (req, res) => {
  res.json({
    success: true,
    service: "TrafficWatch Admin API",
    status: "running"
  });
});

// Admin dashboard statistics
app.get("/api/admin/stats", verifyAdmin, async (req, res) => {
  try {
    const reports = await db.collection("reports").get();

    const total = reports.size;
    let pending = 0;
    let resolved = 0;

    reports.forEach(doc => {
      const status = doc.data().status;

      if (status === "pending") pending++;
      if (status === "resolved") resolved++;
    });

    res.json({ success: true, total, pending, resolved });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Could not load statistics" });
  }
});

// Update report status
app.post("/api/admin/reports/:reportId/status", verifyAdmin, async (req, res) => {
  try {
    const { status } = req.body;
    const allowedStatuses = ["pending", "investigating", "resolved", "rejected"];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ error: "Invalid report status" });
    }

    const reportRef = db.collection("reports").doc(req.params.reportId);
    const report = await reportRef.get();

    if (!report.exists) {
      return res.status(404).json({ error: "Report not found" });
    }

    await reportRef.update({
      status,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    res.json({ success: true, message: "Report status updated" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Could not update report" });
  }
});

// Ban a user from posting
app.post("/api/admin/users/:userId/ban", verifyAdmin, async (req, res) => {
  try {
    const { reason = "Posting restriction" } = req.body;

    await db.collection("userModeration").doc(req.params.userId).set({
      postingBanned: true,
      reason: String(reason).slice(0, 500),
      bannedAt: admin.firestore.FieldValue.serverTimestamp(),
      bannedBy: req.adminUser.uid
    }, { merge: true });

    res.json({ success: true, message: "User banned from posting" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Could not ban user" });
  }
});

// Unban a user
app.delete("/api/admin/users/:userId/ban", verifyAdmin, async (req, res) => {
  try {
    await db.collection("userModeration").doc(req.params.userId).delete();
    res.json({ success: true, message: "User unbanned" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Could not unban user" });
  }
});

// Delete a report
app.delete("/api/admin/reports/:reportId", verifyAdmin, async (req, res) => {
  try {
    const reportRef = db.collection("reports").doc(req.params.reportId);
    const report = await reportRef.get();

    if (!report.exists) {
      return res.status(404).json({ error: "Report not found" });
    }

    await reportRef.delete();

    res.json({ success: true, message: "Report deleted" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Could not delete report" });
  }
});

// Start server
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`TrafficWatch Admin API running on port ${PORT}`);
});
