import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from "typeorm";

@Entity("产品编码目录")
export class 产品编码目录 {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  商品名称!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  商品编码1!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  商品编码2!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  商品编码3!: string;

  @Column({ type: "nvarchar", length: "max", nullable: true })
  商品编码列表!: string;

  @Column({ type: "text", nullable: true })
  详情图!: string;

  @Column({ type: "text", nullable: true })
  SKU图!: string;
}
