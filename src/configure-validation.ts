import { z } from "zod";

// Run before schemas initialize: strict CSPs also report caught eval probes.
z.config({ jitless: true });
