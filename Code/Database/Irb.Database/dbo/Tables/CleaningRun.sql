CREATE TABLE [dbo].[CleaningRun]
(
    [Id]              UNIQUEIDENTIFIER  NOT NULL,
    [RobotId]         UNIQUEIDENTIFIER  NOT NULL,
    -- Historical snapshot reference without cascade FK to avoid SQL Server multiple cascade paths (error 1785).
    [MapId]           UNIQUEIDENTIFIER  NOT NULL,
    [MapVersion]      INT               NOT NULL,
    [AreaIdsJson]     NVARCHAR(MAX)     NOT NULL,
    [CleaningMotors]  BIT               NOT NULL CONSTRAINT [DF_CleaningRun_CleaningMotors] DEFAULT (1),
    [Status]          NVARCHAR(20)      NOT NULL,
    [StartedAt]       DATETIMEOFFSET(7) NOT NULL,
    [EndedAt]         DATETIMEOFFSET(7) NULL,
    [DistanceMm]      FLOAT             NOT NULL CONSTRAINT [DF_CleaningRun_DistanceMm] DEFAULT (0),
    [Bumps]           INT               NOT NULL CONSTRAINT [DF_CleaningRun_Bumps] DEFAULT (0),
    [CoveragePercent] FLOAT             NOT NULL CONSTRAINT [DF_CleaningRun_CoveragePercent] DEFAULT (0),
    [TrailJson]       NVARCHAR(MAX)     NULL,
    [AbortReason]     NVARCHAR(255)     NULL,
    [CreatedAt]       DATETIMEOFFSET(7) NOT NULL,
    [CreatedBy]       NVARCHAR(100)     NOT NULL,
    [ModifiedAt]      DATETIMEOFFSET(7) NULL,
    [ModifiedBy]      NVARCHAR(100)     NULL,
    [RowVersion]      ROWVERSION        NOT NULL,
    CONSTRAINT [PK_CleaningRun] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [FK_CleaningRun_Robot] FOREIGN KEY ([RobotId]) REFERENCES [dbo].[Robot] ([Id]) ON DELETE CASCADE
);
GO

CREATE INDEX [IX_CleaningRun_RobotId_StartedAt] ON [dbo].[CleaningRun] ([RobotId] ASC, [StartedAt] DESC);
GO
