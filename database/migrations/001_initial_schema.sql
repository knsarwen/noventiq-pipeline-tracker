-- ============================================================================
-- Migration 001: Initial Relational Schema
-- Noventiq Malaysia Pipeline Tracker App
-- Compatible with Azure SQL Database & SQLite
-- ============================================================================

-- 1. Teams Table (Strictly Eddie, Lily, Edwin)
CREATE TABLE IF NOT EXISTS Teams (
  TeamID INT PRIMARY KEY,
  TeamLeaderName VARCHAR(50) NOT NULL UNIQUE,
  IsActive BIT DEFAULT 1
);

INSERT OR IGNORE INTO Teams (TeamID, TeamLeaderName, IsActive) VALUES 
(1, 'Eddie', 1),
(2, 'Lily', 1),
(3, 'Edwin', 1);

-- 2. Users Table for RBAC (Single-Tenant Noventiq Directory Mapped)
CREATE TABLE IF NOT EXISTS Users (
  UserID VARCHAR(50) PRIMARY KEY,
  Email VARCHAR(150) NOT NULL UNIQUE,
  FullName VARCHAR(150) NOT NULL,
  Role VARCHAR(50) NOT NULL, -- SuperAdmin, CoAdmin, Management, TeamLeader, AccountManager, Viewer
  AssignedTeam VARCHAR(50), -- Eddie, Lily, Edwin, or NULL
  IsActive BIT DEFAULT 1,
  CreatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  UpdatedAt DATETIME DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO Users (UserID, Email, FullName, Role, AssignedTeam, IsActive) VALUES 
('usr-001', 'admin@noventiq.com', 'Super Administrator', 'SuperAdmin', NULL, 1),
('usr-002', 'coadmin@noventiq.com', 'Co-Administrator', 'CoAdmin', NULL, 1),
('usr-003', 'gm@noventiq.com', 'General Manager / Management', 'Management', NULL, 1),
('usr-004', 'eddie@noventiq.com', 'Eddie Team Leader', 'TeamLeader', 'Eddie', 1),
('usr-005', 'lily@noventiq.com', 'Lily Team Leader', 'TeamLeader', 'Lily', 1),
('usr-006', 'edwin@noventiq.com', 'Edwin Team Leader', 'TeamLeader', 'Edwin', 1),
('usr-007', 'syafiq@noventiq.com', 'Muhammad Syafiq Mahadzir', 'AccountManager', 'Eddie', 1),
('usr-008', 'viewer@noventiq.com', 'Regional Executive Viewer', 'Viewer', NULL, 1);

-- 3. Pipeline Deals Table (1,664+ Active Deals)
CREATE TABLE IF NOT EXISTS PipelineDeals (
  DealID VARCHAR(50) PRIMARY KEY,
  Status VARCHAR(30) DEFAULT 'Won',
  ShipDate VARCHAR(20),
  OwnerAM VARCHAR(100) NOT NULL,
  TeamLeader VARCHAR(50) NOT NULL,
  SolutionSales VARCHAR(100),
  CustomerName VARCHAR(250) NOT NULL,
  OpportunityName VARCHAR(300) NOT NULL,
  CommitLevel VARCHAR(50) NOT NULL, -- Committed, Committed At Risk, Upside, Uncommitted
  SolutionFamily VARCHAR(100) NOT NULL,
  Quarter VARCHAR(10) NOT NULL, -- Q1, Q2, Q3, Q4
  Revenue DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
  GrossProfit DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
  MarginPct DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  Remarks TEXT,
  PromotedFromOppID VARCHAR(50),
  UpdatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  UpdatedBy VARCHAR(200)
);

-- 4. Opportunities Table (Prospective & Competitor Ingestions)
CREATE TABLE IF NOT EXISTS Opportunities (
  OppID VARCHAR(50) PRIMARY KEY,
  Status VARCHAR(30) DEFAULT 'Open',
  ShipDate VARCHAR(20),
  OwnerAM VARCHAR(100) NOT NULL,
  TeamLeader VARCHAR(50) NOT NULL,
  SolutionSales VARCHAR(100),
  CustomerName VARCHAR(250) NOT NULL,
  OpportunityName VARCHAR(300) NOT NULL,
  Stage VARCHAR(50) NOT NULL, -- Open, Committed at Risk, Committed, Confirmed
  SolutionFamily VARCHAR(100) NOT NULL,
  Quarter VARCHAR(10) NOT NULL,
  Revenue DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
  GrossProfit DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
  MarginPct DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  Remarks TEXT,
  IsPromoted BIT DEFAULT 0,
  ImportBatchID VARCHAR(50),
  UpdatedAt DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 5. Audit Logs Table (Append-only)
CREATE TABLE IF NOT EXISTS AuditLogs (
  AuditID INTEGER PRIMARY KEY AUTOINCREMENT,
  EntityType VARCHAR(50) NOT NULL,
  EntityID VARCHAR(50) NOT NULL,
  Action VARCHAR(50) NOT NULL, -- CREATE, UPDATE, PROMOTE, INGEST
  OldValuesJson TEXT,
  NewValuesJson TEXT,
  ChangedBy VARCHAR(200) NOT NULL,
  ChangedAt DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for Universal Filter Performance
CREATE INDEX IF NOT EXISTS idx_pipeline_am ON PipelineDeals (OwnerAM);
CREATE INDEX IF NOT EXISTS idx_pipeline_team ON PipelineDeals (TeamLeader);
CREATE INDEX IF NOT EXISTS idx_pipeline_quarter ON PipelineDeals (Quarter);
CREATE INDEX IF NOT EXISTS idx_pipeline_commit ON PipelineDeals (CommitLevel);
CREATE INDEX IF NOT EXISTS idx_pipeline_family ON PipelineDeals (SolutionFamily);
