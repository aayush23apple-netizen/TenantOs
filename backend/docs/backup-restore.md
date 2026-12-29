# TenantOS – Database Backup and Restore Guide

## 1. Database Architecture

TenantOS currently uses:

- Master database: tenantos_master
- Tenant database: tenant_company-a
- Tenant database: tenant_company-b

Each tenant database must be backed up and restored independently, along with the master database.

## 2. Prerequisites

- MongoDB Database Tools installed.
- Authorized MongoDB Atlas database access.
- A secure MongoDB connection URI.
- Sufficient local storage for backup files.

Never commit database credentials or backup files containing production data to GitHub.

## 3. Creating a Backup

Run the following commands in a secure terminal.

Replace the placeholder with the authorized connection URI. Do not save credentials in source code.

Master database:

    mongodump --uri="<MONGODB_URI>" --db=tenantos_master --out="./backups"

Tenant A:

    mongodump --uri="<MONGODB_URI>" --db=tenant_company-a --out="./backups"

Tenant B:

    mongodump --uri="<MONGODB_URI>" --db=tenant_company-b --out="./backups"

The backup directory contains database-specific BSON data and metadata.

## 4. Restoring a Backup

Restore the master database:

    mongorestore --uri="<MONGODB_URI>" --db=tenantos_master ./backups/tenantos_master

Restore Tenant A:

    mongorestore --uri="<MONGODB_URI>" --db=tenant_company-a ./backups/tenant_company-a

Restore Tenant B:

    mongorestore --uri="<MONGODB_URI>" --db=tenant_company-b ./backups/tenant_company-b

For an intentional replacement of existing collections, review the impact before using the --drop option. Never use it against a live database without an approved recovery plan.

## 5. Recovery Verification

After restoration:

1. Confirm that all expected databases exist.
2. Verify Tenant documents in tenantos_master.
3. Verify User, Role, Invitation and Record collections in each tenant database.
4. Check document counts against the backup.
5. Verify indexes.
6. Test tenant resolution for Company A and Company B.
7. Confirm that tenant data remains isolated.

## 6. Operational Recommendations

- Schedule backups according to business recovery requirements.
- Encrypt backups at rest and during transfer.
- Restrict backup access to authorized administrators.
- Store backups separately from the primary database.
- Periodically test restoration rather than assuming backups are valid.
- Define recovery point and recovery time objectives before production use.

## 7. Current Project Status

This document defines the manual backup and restoration procedure.

Automated scheduled backups, off-site retention and disaster-recovery testing are not yet implemented.
