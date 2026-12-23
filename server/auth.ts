import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { scrypt, randomBytes, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { storage } from "./storage";
import { pool } from "./db";
import { isAdminUser, isOwnerUser } from "./owner";
import type { Express } from "express";
import type { User } from "@shared/schema";

const scryptAsync = promisify(scrypt);

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${buf.toString("hex")}.${salt}`;
}

async function comparePasswords(supplied: string, stored: string): Promise<boolean> {
  const [hashed, salt] = stored.split(".");
  const buf = (await scryptAsync(supplied, salt, 64)) as Buffer;
  return timingSafeEqual(buf, Buffer.from(hashed, "hex"));
}

declare global {
  namespace Express {
    interface User {
      id: string;
      email: string;
      name: string;
      password: string;
      emailVerified: boolean;
      verificationToken: string | null;
      resetToken: string | null;
      resetTokenExpiry: Date | null;
      createdAt: Date | null;
    }
  }
}

const DEV_SESSION_SECRET = "taleweaver-session-secret-dev";

export function getSessionSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.SESSION_SECRET?.trim();
  if (env.NODE_ENV === "production") {
    if (!secret) {
      throw new Error("SESSION_SECRET must be set when NODE_ENV is production");
    }
    return secret;
  }
  return secret || DEV_SESSION_SECRET;
}

export function getSessionCookieOptions(env: NodeJS.ProcessEnv = process.env) {
  const isProduction = env.NODE_ENV === "production";
  return {
    maxAge: 30 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isProduction,
  };
}

export function setupAuth(app: Express) {
  const PgStore = connectPgSimple(session);

  // Replit Autoscale terminates HTTPS at the proxy; trust the first hop so
  // secure cookies and req.secure reflect the original client connection.
  app.set("trust proxy", 1);

  app.use(
    session({
      store: new PgStore({
        pool,
        createTableIfMissing: true,
      }),
      secret: getSessionSecret(),
      resave: false,
      saveUninitialized: false,
      proxy: true,
      cookie: getSessionCookieOptions(),
    })
  );

  app.use(passport.initialize());
  app.use(passport.session());

  passport.use(
    new LocalStrategy(
      { usernameField: "email" },
      async (email, password, done) => {
        try {
          const user = await storage.getUserByEmail(email);
          if (!user) return done(null, false, { message: "Invalid email or password" });
          const isValid = await comparePasswords(password, user.password);
          if (!isValid) return done(null, false, { message: "Invalid email or password" });
          return done(null, user);
        } catch (err) {
          return done(err);
        }
      }
    )
  );

  passport.serializeUser((user, done) => done(null, user.id));
  passport.deserializeUser(async (id: string, done) => {
    try {
      const user = await storage.getUser(id);
      done(null, user || null);
    } catch (err) {
      done(err);
    }
  });

  app.post("/api/auth/register", async (req, res, next) => {
    try {
      const { email, name, password } = req.body;
      if (!email || !password || !name) {
        return res.status(400).json({ message: "Email, name, and password are required" });
      }

      const existing = await storage.getUserByEmail(email);
      if (existing) {
        return res.status(400).json({ message: "An account with this email already exists" });
      }

      const hashed = await hashPassword(password);
      const verificationToken = randomBytes(32).toString("hex");
      const user = await storage.createUser({ email, name, password: hashed });

      await storage.updateUser(user.id, { verificationToken });

      req.login(user, (err) => {
        if (err) return next(err);
        const { password: _, ...safeUser } = user;
        res.status(201).json({ ...safeUser, isOwner: isOwnerUser(safeUser), isAdmin: isAdminUser(safeUser) });
      });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/auth/verify-email", async (req, res, next) => {
    try {
      const { token } = req.query;
      if (!token || typeof token !== "string") {
        return res.status(400).json({ message: "Invalid token" });
      }

      const allUsers = await pool.query("SELECT * FROM users WHERE verification_token = $1", [token]);
      if (allUsers.rows.length === 0) {
        return res.status(400).json({ message: "Invalid or expired token" });
      }

      const userId = allUsers.rows[0].id;
      await storage.updateUser(userId, { emailVerified: true, verificationToken: null });

      res.json({ message: "Email verified successfully" });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/auth/resend-verification", async (req, res, next) => {
    try {
      if (!req.isAuthenticated()) {
        return res.status(401).json({ message: "Not authenticated" });
      }

      const user = await storage.getUser(req.user!.id);
      if (!user) return res.status(404).json({ message: "User not found" });

      if (user.emailVerified) {
        return res.json({ message: "Email already verified" });
      }

      const verificationToken = randomBytes(32).toString("hex");
      await storage.updateUser(user.id, { verificationToken });

      res.json({ message: "Verification email sent" });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/auth/login", (req, res, next) => {
    passport.authenticate("local", (err: any, user: User | false, info: any) => {
      if (err) return next(err);
      if (!user) return res.status(401).json({ message: info?.message || "Invalid credentials" });
      req.login(user, (err) => {
        if (err) return next(err);
        const { password: _, ...safeUser } = user;
        res.json({ ...safeUser, isOwner: isOwnerUser(safeUser), isAdmin: isAdminUser(safeUser) });
      });
    })(req, res, next);
  });

  app.post("/api/auth/logout", (req, res, next) => {
    req.logout((err) => {
      if (err) return next(err);
      res.json({ message: "Logged out" });
    });
  });

  app.get("/api/auth/me", (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ message: "Not authenticated" });
    const { password: _, ...safeUser } = req.user!;
    res.json({ ...safeUser, isOwner: isOwnerUser(safeUser), isAdmin: isAdminUser(safeUser) });
  });
}
