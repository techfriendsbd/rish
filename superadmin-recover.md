# Production superadmin recovery

The designated Rish BackOffice superadmin account is `superadming@rish.bd`. Its OTP mailbox is `info@banglacraft.org`.

## Recovery procedure

1. The authorized VPS operator connects to the production server using the existing pinned SSH connection. Confirm the deployed release includes migration 0014 and password-based BackOffice sign-in.
2. Run the following command in the live BackOffice container.

   ```bash
   docker exec -it rish-backoffice-1 pnpm backoffice:bootstrap --recover
   ```

3. Privately deliver the newly generated 12-character password to the verified account owner through an approved private channel.
4. The superadmin signs in at [Rish BackOffice](https://rish.bd/backoffice/sign-in), enters the password, and verifies the six-digit OTP sent to `info@banglacraft.org`.

Recovery revokes existing superadmin sessions and pending OTPs, replaces the password, and records the recovery in the audit log. Each OTP is single-use and expires after 10 minutes.

For a fresh database with no superadmin account, run the same command without `--recover`.

See the [deployment recovery procedure](deploy/README.md#backoffice-activation-and-recovery).
