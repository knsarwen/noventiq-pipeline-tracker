-- ============================================================================
-- Noventiq Malaysia Pipeline Tracker App
-- Azure SQL Database Schema Definition (DDL)
-- Target: sqldb-noventiq-pipeline-staging
-- ============================================================================

-- 1. Users Table (RBAC Management)
IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='Users' and xtype='U')
BEGIN
    CREATE TABLE Users (
        id NVARCHAR(50) PRIMARY KEY,
        email NVARCHAR(255) NOT NULL UNIQUE,
        fullName NVARCHAR(255) NOT NULL,
        role NVARCHAR(50) NOT NULL, -- SuperAdmin, CoAdmin, Management, TeamLeader, AccountManager, Viewer
        assignedTeam NVARCHAR(50) NULL, -- 'Eddie', 'Lily', 'Edwin' (Required for TeamLeader)
        isActive INT NOT NULL DEFAULT 1,
        createdAt DATETIME2 DEFAULT SYSUTCDATETIME()
    );

    -- Seed Default System Personas
    INSERT INTO Users (id, email, fullName, role, assignedTeam, isActive)
    VALUES 
    ('usr-001', 'admin@noventiq.com', 'Super Administrator', 'SuperAdmin', NULL, 1),
    ('usr-002', 'coadmin@noventiq.com', 'Co-Administrator', 'CoAdmin', NULL, 1),
    ('usr-003', 'gm@noventiq.com', 'General Manager / Management', 'Management', NULL, 1),
    ('usr-004', 'eddie@noventiq.com', 'Eddie Team Leader', 'TeamLeader', 'Eddie', 1),
    ('usr-005', 'lily@noventiq.com', 'Lily Team Leader', 'TeamLeader', 'Lily', 1),
    ('usr-006', 'edwin@noventiq.com', 'Edwin Team Leader', 'TeamLeader', 'Edwin', 1),
    ('usr-007', 'syafiq@noventiq.com', 'Muhammad Syafiq Mahadzir', 'AccountManager', 'Eddie', 1),
    ('usr-008', 'viewer@noventiq.com', 'Regional Executive Viewer', 'Viewer', NULL, 1);
END;

-- 2. Pipeline Deals Table (Phase 1 Master Pipeline)
IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='PipelineDeals' and xtype='U')
BEGIN
    CREATE TABLE PipelineDeals (
        id NVARCHAR(50) PRIMARY KEY,
        status NVARCHAR(50) NOT NULL DEFAULT 'Committed',
        shipDate NVARCHAR(50) NULL,
        am NVARCHAR(255) NOT NULL,
        ss NVARCHAR(255) NULL,
        team NVARCHAR(50) NOT NULL,
        customer NVARCHAR(255) NOT NULL,
        oppName NVARCHAR(500) NOT NULL,
        stage NVARCHAR(100) NOT NULL,
        solutionFamily NVARCHAR(100) NOT NULL,
        quarter NVARCHAR(50) NOT NULL,
        revenue FLOAT NOT NULL DEFAULT 0,
        cost FLOAT NOT NULL DEFAULT 0,
        profit FLOAT NOT NULL DEFAULT 0,
        marginPct FLOAT NOT NULL DEFAULT 0,
        remarks NVARCHAR(MAX) NULL,
        updatedAt DATETIME2 DEFAULT SYSUTCDATETIME()
    );
END;

-- 3. Opportunity Deals Table (Phase 2 Opportunity Renewals)
IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='OpportunityDeals' and xtype='U')
BEGIN
    CREATE TABLE OpportunityDeals (
        id NVARCHAR(50) PRIMARY KEY,
        status NVARCHAR(50) NOT NULL DEFAULT 'Open',
        shipDate NVARCHAR(50) NULL,
        am NVARCHAR(255) NOT NULL,
        team NVARCHAR(50) NOT NULL,
        customer NVARCHAR(255) NOT NULL,
        oppName NVARCHAR(500) NOT NULL,
        stage NVARCHAR(100) NOT NULL,
        solutionFamily NVARCHAR(100) NOT NULL,
        quarter NVARCHAR(50) NOT NULL,
        revenue FLOAT NOT NULL DEFAULT 0,
        cost FLOAT NOT NULL DEFAULT 0,
        profit FLOAT NOT NULL DEFAULT 0,
        marginPct FLOAT NOT NULL DEFAULT 0,
        isPromoted BIT NOT NULL DEFAULT 0,
        remarks NVARCHAR(MAX) NULL,
        updatedAt DATETIME2 DEFAULT SYSUTCDATETIME()
    );
END;

-- 4. Audit Logs Table (Full Traceability)
IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='AuditLogs' and xtype='U')
BEGIN
    CREATE TABLE AuditLogs (
        auditId BIGINT IDENTITY(1,1) PRIMARY KEY,
        entityType NVARCHAR(50) NOT NULL,
        entityId NVARCHAR(50) NOT NULL,
        action NVARCHAR(50) NOT NULL, -- CREATE, UPDATE, PROMOTE
        oldValues NVARCHAR(MAX) NULL,
        newValues NVARCHAR(MAX) NULL,
        changedBy NVARCHAR(255) NOT NULL,
        timestamp DATETIME2 DEFAULT SYSUTCDATETIME()
    );
END;
